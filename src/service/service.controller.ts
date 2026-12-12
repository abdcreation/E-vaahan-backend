import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { IsIn, IsString, MinLength } from 'class-validator';
import { DataSource, In, Repository } from 'typeorm';
import { CurrentUser, Roles } from '../common/auth';
import { SERVICE_STEPS } from '../common/catalog';
import { ADMIN_ROLES, GARAGE_ROLES } from '../common/roles';
import { estimateFor } from '../common/schedule';
import { makeCode } from '../common/util';
import { ServiceJob, User, Vehicle } from '../entities';
import { WalletService } from '../wallet/wallet.service';

class CreateJobDto {
  @IsString() vehicleReg: string;
  @IsString() @MinLength(3) task: string;
  @IsString() @MinLength(2) garage: string;
  @IsIn(['Pickup & drop', 'Visit garage', 'Doorstep']) mode: string;
}

const view = (j: ServiceJob) => ({ ...j, stepName: SERVICE_STEPS[j.step], estimateTotal: j.estimate?.reduce((s, [, c]) => s + c, 0) ?? null });
/** Admins, or the garage/mechanic whose business the job was sent to. */
const canWork = (u: User, j: ServiceJob) => ADMIN_ROLES.includes(u.role) || (GARAGE_ROLES.includes(u.role) && !!u.businessName && u.businessName === j.garage);

@Controller()
export class ServiceController {
  constructor(
    private wallet: WalletService,
    @InjectDataSource() private ds: DataSource,
    @InjectRepository(ServiceJob) private jobs: Repository<ServiceJob>,
    @InjectRepository(User) private users: Repository<User>,
  ) {}

  /** Garages and mechanics customers can send jobs to. */
  @Get('garages')
  async garages() {
    const rows = await this.users.find({ where: { role: In(GARAGE_ROLES) } });
    return [...new Set(rows.map((r) => r.businessName).filter(Boolean))];
  }

  @Post('service-jobs')
  async create(@CurrentUser() u: User, @Body() b: CreateJobDto) {
    const v = await this.ds.getRepository(Vehicle).findOneBy({ userId: u.id, reg: b.vehicleReg });
    if (!v) throw new BadRequestException('Choose one of your vehicles.');
    const j = await this.jobs.save(this.jobs.create({ code: makeCode('SR'), userId: u.id, customerName: u.name, vehicleReg: v.reg, model: v.model, task: b.task.trim(), garage: b.garage.trim(), mode: b.mode, step: 0, paid: 0 }));
    return view(j);
  }

  @Get('service-jobs')
  async mine(@CurrentUser() u: User) {
    return (await this.jobs.find({ where: { userId: u.id }, order: { createdAt: 'DESC' } })).map(view);
  }

  /** The garage's desk: open jobs sent to it. Admins see all. */
  @Get('service-jobs/desk')
  @Roles(...GARAGE_ROLES, ...ADMIN_ROLES)
  async desk(@CurrentUser() u: User) {
    const where = ADMIN_ROLES.includes(u.role) ? {} : u.businessName ? { garage: u.businessName } : null;
    if (!where) return [];
    return (await this.jobs.find({ where, order: { createdAt: 'DESC' } })).filter((j) => j.step < 5).map(view);
  }

  /** Customer approves the estimate and pays. Work starts only after payment. */
  @Post('service-jobs/:id/approve')
  async approve(@CurrentUser() u: User, @Param('id') id: string) {
    return view(
      await this.ds.transaction(async (m) => {
        const j = await m.findOne(ServiceJob, { where: { id, userId: u.id }, lock: { mode: 'pessimistic_write' } });
        if (!j) throw new NotFoundException('Request not found.');
        if (j.step !== 2 || !j.estimate) throw new BadRequestException('There is no estimate waiting for your approval.');
        const total = j.estimate.reduce((s, [, c]) => s + c, 0);
        await this.wallet.debit(m, u.id, total, `Service ${j.code}, ${j.garage}`, j.code);
        j.step = 3;
        j.paid = total;
        return m.save(ServiceJob, j);
      }),
    );
  }

  /** Garage moves the job on: accept → send estimate → (customer pays) → ready → delivered. */
  @Post('service-jobs/:id/advance')
  @Roles(...GARAGE_ROLES, ...ADMIN_ROLES)
  async advance(@CurrentUser() u: User, @Param('id') id: string) {
    return view(
      await this.ds.transaction(async (m) => {
        const j = await m.findOne(ServiceJob, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!j) throw new NotFoundException('Job not found.');
        if (!canWork(u, j)) throw new ForbiddenException('This job was sent to another garage.');
        if (j.step === 2) throw new BadRequestException('Waiting for the customer to approve and pay.');
        if (j.step >= 5) throw new BadRequestException('This job is already delivered.');
        if (j.step === 1) {
          const v = await m.findOneBy(Vehicle, { userId: j.userId, reg: j.vehicleReg });
          j.estimate = v ? estimateFor(v, j.task) : [[j.task, 1800], ['Labour', 900]];
        }
        if (j.step === 4 && j.paid > 0) {
          // Delivered: pay the garage what the customer paid. (Platform commission is applied here later.)
          const garage = await m.findOneBy(User, { businessName: j.garage, role: In(GARAGE_ROLES) });
          if (garage) await this.wallet.credit(m, garage.id, j.paid, `Payout ${j.code}`, j.code);
        }
        j.step += 1;
        return m.save(ServiceJob, j);
      }),
    );
  }
}
