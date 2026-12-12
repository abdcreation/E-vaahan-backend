import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import { CurrentUser, Roles } from '../common/auth';
import { RSA_PLANS, SOS_SERVICES, SOS_STEPS } from '../common/catalog';
import { ADMIN_ROLES, SOS_DESK_ROLES } from '../common/roles';
import { makeCode } from '../common/util';
import { SosRequest, User, Vehicle } from '../entities';
import { WalletService } from '../wallet/wallet.service';

class CreateSosDto {
  @IsString() service: string;
  @IsString() @MinLength(2) option: string;
  @IsString() vehicleReg: string;
}
class AdvanceDto { @IsOptional() @IsString() @MinLength(2) partner?: string; }
class PlanDto { @IsIn(Object.keys(RSA_PLANS)) name: string; }

const view = (s: SosRequest) => ({ ...s, stepName: s.cancelled ? 'Cancelled' : SOS_STEPS[s.step] });
const open = (s: SosRequest) => !s.cancelled && s.step < SOS_STEPS.length - 1;

@Controller('sos')
export class SosController {
  constructor(private wallet: WalletService, @InjectDataSource() private ds: DataSource, @InjectRepository(SosRequest) private sos: Repository<SosRequest>) {}

  @Get('services')
  services() {
    return Object.entries(SOS_SERVICES).map(([name, v]) => ({ name, ...v }));
  }

  @Get() async mine(@CurrentUser() u: User) {
    return (await this.sos.find({ where: { userId: u.id }, order: { createdAt: 'DESC' } })).map(view);
  }

  /** Free services (accident help, etc.) never need a balance, so help is never blocked by an empty wallet. */
  @Post()
  async create(@CurrentUser() u: User, @Body() b: CreateSosDto) {
    const svc = SOS_SERVICES[b.service];
    if (!svc) throw new BadRequestException('Unknown service.');
    return view(
      await this.ds.transaction(async (m) => {
        const me = await m.findOne(User, { where: { id: u.id }, lock: { mode: 'pessimistic_write' } }); // serialises requests from one user
        if (!me) throw new BadRequestException('Account not found.');
        const existing = await m.findBy(SosRequest, { userId: u.id });
        if (existing.some(open)) throw new BadRequestException('You already have an open roadside request. Track it first.');
        const v = await m.findOneBy(Vehicle, { userId: u.id, reg: b.vehicleReg });
        if (!v) throw new BadRequestException('Choose one of your vehicles.');
        const fee = me.rsaPlan ? 0 : svc.price;
        const code = makeCode('RSA');
        if (fee > 0) await this.wallet.debit(m, u.id, fee, `Roadside: ${b.service}`, code);
        return m.save(SosRequest, m.create(SosRequest, { code, userId: u.id, customerName: u.name, mobile: u.mobile, service: b.service, option: b.option, vehicleReg: v.reg, area: u.area, fee, eta: svc.eta, step: 0, partner: null, cancelled: false }));
      }),
    );
  }

  /** Full refund while no partner is on the way yet; none after (the partner has already set off). */
  @Post(':id/cancel')
  async cancel(@CurrentUser() u: User, @Param('id') id: string) {
    return view(
      await this.ds.transaction(async (m) => {
        const s = await m.findOne(SosRequest, { where: { id, userId: u.id }, lock: { mode: 'pessimistic_write' } });
        if (!s) throw new NotFoundException('Request not found.');
        if (s.cancelled) throw new BadRequestException('Already cancelled.');
        if (s.step >= 3) throw new BadRequestException('Help has already arrived, so this cannot be cancelled.');
        s.cancelled = true;
        if (s.step < 2 && s.fee > 0) await this.wallet.credit(m, u.id, s.fee, `Refund ${s.code}`, s.code);
        return m.save(SosRequest, s);
      }),
    );
  }

  @Post('plan')
  async plan(@CurrentUser() u: User, @Body() b: PlanDto) {
    return this.ds.transaction(async (m) => {
      const me = await m.findOneOrFail(User, { where: { id: u.id }, lock: { mode: 'pessimistic_write' } });
      if (me.rsaPlan) throw new BadRequestException('You already have a plan.');
      await this.wallet.debit(m, u.id, RSA_PLANS[b.name], `Roadside plan: ${b.name}`);
      // Update only this column: saving the whole (now stale) user would overwrite the balance the payment just changed.
      await m.update(User, { id: u.id }, { rsaPlan: b.name });
      return { rsaPlan: b.name };
    });
  }

  /** The desk: admins see every open request, a towing partner sees the ones assigned to it. */
  @Get('desk') @Roles(...SOS_DESK_ROLES)
  async desk(@CurrentUser() u: User) {
    const all = (await this.sos.find({ order: { createdAt: 'DESC' } })).filter(open);
    return (ADMIN_ROLES.includes(u.role) ? all : all.filter((s) => !!u.businessName && s.partner === u.businessName)).map(view);
  }

  @Post(':id/advance') @Roles(...SOS_DESK_ROLES)
  async advance(@CurrentUser() u: User, @Param('id') id: string, @Body() b: AdvanceDto) {
    return view(
      await this.ds.transaction(async (m) => {
        const s = await m.findOne(SosRequest, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!s || s.cancelled) throw new NotFoundException('Request not found.');
        if (s.step >= SOS_STEPS.length - 1) throw new BadRequestException('Already resolved.');
        const admin = ADMIN_ROLES.includes(u.role);
        if (s.step === 0) {
          if (!admin) throw new ForbiddenException('The eVaahan desk assigns the partner.');
          if (!b.partner?.trim()) throw new BadRequestException('Choose a partner to assign.');
          s.partner = b.partner.trim();
        } else if (!admin && (!u.businessName || s.partner !== u.businessName)) {
          throw new ForbiddenException('This request is assigned to another partner.');
        }
        s.step += 1;
        return m.save(SosRequest, s);
      }),
    );
  }
}
