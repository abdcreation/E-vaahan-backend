import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, NotFoundException, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';
import { DataSource, ILike, In, Repository } from 'typeorm';
import { CurrentUser, Roles } from '../common/auth';
import { COUPONS, ORDER_STEPS, type InstallMode } from '../common/catalog';
import { ADMIN_ROLES, SELLER_ROLES } from '../common/roles';
import { makeCode } from '../common/util';
import { Order, Product, User, Vehicle } from '../entities';
import { WalletService } from '../wallet/wallet.service';

class LineDto {
  @IsInt() productId: number;
  @IsInt() @Min(1) @Max(10) qty: number;
  @IsIn(['Self', 'Garage', 'Mechanic']) mode: InstallMode;
  @IsOptional() @IsString() who?: string;
  @IsString() vehicleReg: string;
}
class CheckoutDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => LineDto) items: LineDto[];
  @IsOptional() @IsString() coupon?: string;
}

const view = (o: Order) => ({ ...o, stepName: o.cancelled ? 'Cancelled' : ORDER_STEPS[o.mode as InstallMode][o.step] });
const canWork = (u: User, o: Order) => ADMIN_ROLES.includes(u.role) || (SELLER_ROLES.includes(u.role) && !!u.businessName && u.businessName === o.seller);

/** Split `total` across lines in proportion to `weights`, to the rupee, so the parts always add back to `total`. */
export function splitExactly(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
  return out;
}

@Controller()
export class ShopController {
  constructor(
    private wallet: WalletService,
    @InjectDataSource() private ds: DataSource,
    @InjectRepository(Product) private products: Repository<Product>,
    @InjectRepository(Order) private orders: Repository<Order>,
  ) {}

  @Get('products')
  list(@Query('q') q?: string, @Query('category') category?: string, @Query('limit') limit = '100') {
    return this.products.find({
      where: { ...(category && category !== 'All' ? { sub: category } : {}), ...(q ? { name: ILike(`%${q.replace(/[%_]/g, '')}%`) } : {}) },
      order: { id: 'ASC' },
      take: Math.min(Number(limit) || 100, 200),
    });
  }

  @Get('products/:id')
  async product(@Param('id', ParseIntPipe) id: number) {
    const p = await this.products.findOneBy({ id });
    if (!p) throw new NotFoundException('Product not found.');
    return p;
  }

  /** Prices are always worked out here from the catalogue. Whatever the app shows, it cannot change what is charged. */
  @Post('orders/checkout')
  async checkout(@CurrentUser() u: User, @Body() b: CheckoutDto, @Headers('idempotency-key') key?: string) {
    const coupon = b.coupon?.trim().toUpperCase();
    if (coupon && !COUPONS[coupon]) throw new BadRequestException('This coupon code is not valid.');

    const orders = await this.ds.transaction(async (m) => {
      const lines: { dto: LineDto; p: Product; parts: number; labour: number; mode: InstallMode; who: string }[] = [];
      for (const dto of b.items) {
        const p = await m.findOneBy(Product, { id: dto.productId });
        if (!p) throw new BadRequestException(`Product ${dto.productId} is not listed.`);
        const v = await m.findOneBy(Vehicle, { userId: u.id, reg: dto.vehicleReg });
        if (!v) throw new BadRequestException('Choose one of your vehicles.');
        if (!p.fit.includes(v.cat)) throw new BadRequestException(`"${p.name}" does not fit ${v.reg} (${v.cat}).`);
        const fitted = dto.mode !== 'Self' && p.installFee > 0;
        if (fitted && !dto.who?.trim()) throw new BadRequestException('Choose who will fit it.');
        lines.push({ dto, p, parts: p.price * dto.qty, labour: fitted ? p.installFee : 0, mode: fitted ? dto.mode : 'Self', who: fitted ? dto.who!.trim() : '' });
      }
      const parts = lines.reduce((s, l) => s + l.parts, 0);
      const labour = lines.reduce((s, l) => s + l.labour, 0);
      const safety = lines.filter((l) => l.p.sub === 'Safety').reduce((s, l) => s + l.parts, 0);
      const c = coupon ? COUPONS[coupon] : undefined;
      if (c && parts + labour < c.min) throw new BadRequestException(`This coupon needs an order above ₹${c.min}.`);
      const discount = c ? Math.min(c.calc(parts, labour, safety), parts + labour) : 0;
      const total = parts + labour - discount;

      await this.wallet.debit(m, u.id, total, `Parts order (${lines.length} item${lines.length > 1 ? 's' : ''})${coupon ? ', ' + coupon : ''}`, undefined, key);

      const shares = splitExactly(discount, lines.map((l) => l.parts + l.labour));
      return m.save(Order, lines.map((l, i) =>
        m.create(Order, { code: makeCode('OD'), userId: u.id, customerName: u.name, productId: l.p.id, name: l.p.name, qty: l.dto.qty, parts: l.parts, labour: l.labour, discount: shares[i], paid: l.parts + l.labour - shares[i], mode: l.mode, who: l.who, seller: l.p.seller, vehicleReg: l.dto.vehicleReg, step: 0, cancelled: false }),
      ));
    });
    return orders.map(view);
  }

  @Get('orders')
  async mine(@CurrentUser() u: User) {
    return (await this.orders.find({ where: { userId: u.id }, order: { createdAt: 'DESC' } })).map(view);
  }

  /** Customer cancels before the seller has packed it. The refund is exactly what was charged for that line. */
  @Post('orders/:id/cancel')
  async cancel(@CurrentUser() u: User, @Param('id') id: string) {
    return view(
      await this.ds.transaction(async (m) => {
        const o = await m.findOne(Order, { where: { id, userId: u.id }, lock: { mode: 'pessimistic_write' } });
        if (!o) throw new NotFoundException('Order not found.');
        if (o.cancelled) throw new BadRequestException('Already cancelled.');
        if (o.step > 0) throw new BadRequestException('This order has already left the seller. Raise a return from Help.');
        o.cancelled = true;
        await this.wallet.credit(m, u.id, o.paid, `Refund ${o.code}`, o.code);
        return m.save(Order, o);
      }),
    );
  }

  @Get('orders/desk')
  @Roles(...SELLER_ROLES, ...ADMIN_ROLES)
  async desk(@CurrentUser() u: User) {
    const where = ADMIN_ROLES.includes(u.role) ? {} : u.businessName ? { seller: u.businessName } : null;
    if (!where) return [];
    return (await this.orders.find({ where, order: { createdAt: 'DESC' } })).filter((o) => !o.cancelled && o.step < ORDER_STEPS[o.mode as InstallMode].length - 1).map(view);
  }

  @Post('orders/:id/advance')
  @Roles(...SELLER_ROLES, ...ADMIN_ROLES)
  async advance(@CurrentUser() u: User, @Param('id') id: string) {
    return view(
      await this.ds.transaction(async (m) => {
        const o = await m.findOne(Order, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!o || o.cancelled) throw new NotFoundException('Order not found.');
        if (!canWork(u, o)) throw new ForbiddenException('This order belongs to another seller.');
        if (o.step >= ORDER_STEPS[o.mode as InstallMode].length - 1) throw new BadRequestException('This order is complete.');
        o.step += 1;
        if (o.step === ORDER_STEPS[o.mode as InstallMode].length - 1) {
          // Completed: pay the seller for the parts. The fitting fee is for whoever fitted it (paid out when fitters have accounts).
          const seller = await m.findOneBy(User, { businessName: o.seller, role: In(SELLER_ROLES) });
          const payout = Math.max(o.paid - o.labour, 0);
          if (seller && payout > 0) await this.wallet.credit(m, seller.id, payout, `Payout ${o.code}`, o.code);
        }
        return m.save(Order, o);
      }),
    );
  }
}
