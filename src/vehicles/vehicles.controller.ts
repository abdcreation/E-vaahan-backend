import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, Post } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { DataSource, Repository } from 'typeorm';
import { CurrentUser } from '../common/auth';
import { health, schedule } from '../common/schedule';
import { Challan, DocumentRec, FastagTag, User, Vehicle } from '../entities';
import { WalletService } from '../wallet/wallet.service';

const CATS = ['Private car', 'Two-wheeler', 'EV car', 'Auto rickshaw', 'E-rickshaw / Toto', '3W cargo loader', 'Pickup / daala', 'Mini truck', 'Truck', 'Bus'];
class AddVehicleDto {
  @Matches(/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/, { message: 'Enter the registration like WB02AK4521.' }) reg: string;
  @IsString() model: string;
  @IsIn(CATS) cat: string;
  @IsIn(['Petrol', 'Diesel', 'CNG', 'Electric']) fuel: string;
  @IsInt() @Min(1980) @Max(2100) year: number;
  @IsOptional() @IsInt() @Min(0) km?: number;
}
class AmountDto { @IsInt() @Min(100) @Max(50000) amount: number; }

@Controller('vehicles')
export class VehiclesController {
  constructor(@InjectRepository(Vehicle) private vehicles: Repository<Vehicle>) {}

  @Get()
  async list(@CurrentUser() u: User) {
    const rows = await this.vehicles.find({ where: { userId: u.id }, order: { reg: 'ASC' } });
    return rows.map((v) => ({ ...v, health: health(v) }));
  }

  @Post()
  async add(@CurrentUser() u: User, @Body() b: AddVehicleDto) {
    if (await this.vehicles.existsBy({ userId: u.id, reg: b.reg })) throw new BadRequestException('This vehicle is already in your list.');
    const commercial = !['Private car', 'Two-wheeler', 'EV car'].includes(b.cat);
    return this.vehicles.save(this.vehicles.create({ userId: u.id, reg: b.reg, model: b.model.trim(), cat: b.cat, fuel: b.fuel, year: b.year, km: b.km ?? 0, use: commercial ? 'Commercial' : 'Private', puc: b.fuel === 'Electric' ? 'Not required' : '—', pucSt: b.fuel === 'Electric' ? 'ok' : 'warn' }));
  }

  @Get(':reg')
  async one(@CurrentUser() u: User, @Param('reg') reg: string) {
    const v = await this.vehicles.findOneBy({ userId: u.id, reg });
    if (!v) throw new NotFoundException('Vehicle not found.');
    return { ...v, health: health(v), schedule: schedule(v) };
  }
}

@Controller('documents')
export class DocumentsController {
  constructor(@InjectRepository(DocumentRec) private docs: Repository<DocumentRec>) {}
  @Get() list(@CurrentUser() u: User) { return this.docs.find({ where: { userId: u.id } }); }
}

@Controller('fastag')
export class FastagController {
  constructor(private wallet: WalletService, @InjectDataSource() private ds: DataSource, @InjectRepository(FastagTag) private tags: Repository<FastagTag>) {}

  @Get() list(@CurrentUser() u: User) { return this.tags.find({ where: { userId: u.id } }); }

  @Post(':reg/recharge')
  async recharge(@CurrentUser() u: User, @Param('reg') reg: string, @Body() b: AmountDto, @Headers('idempotency-key') key?: string) {
    return this.ds.transaction(async (m) => {
      const tag = await m.findOne(FastagTag, { where: { userId: u.id, reg }, lock: { mode: 'pessimistic_write' } });
      if (!tag) throw new NotFoundException('No FASTag for this vehicle.');
      await this.wallet.debit(m, u.id, b.amount, `FASTag recharge ${reg}`, reg, key);
      tag.balance += b.amount;
      return m.save(FastagTag, tag);
    });
  }
}

@Controller('challans')
export class ChallansController {
  constructor(private wallet: WalletService, @InjectDataSource() private ds: DataSource, @InjectRepository(Challan) private challans: Repository<Challan>) {}

  @Get() list(@CurrentUser() u: User) { return this.challans.find({ where: { userId: u.id }, order: { ref: 'DESC' } }); }

  @Post(':id/pay')
  async pay(@CurrentUser() u: User, @Param('id') id: string) {
    return this.ds.transaction(async (m) => {
      // Locking the challan row means a double tap can never charge twice.
      const c = await m.findOne(Challan, { where: { id, userId: u.id }, lock: { mode: 'pessimistic_write' } });
      if (!c) throw new NotFoundException('Challan not found.');
      if (c.status === 'Paid') throw new BadRequestException('This challan is already paid.');
      await this.wallet.debit(m, u.id, c.amount, `e-Challan ${c.ref}`, c.ref);
      c.status = 'Paid';
      return m.save(Challan, c);
    });
  }
}
