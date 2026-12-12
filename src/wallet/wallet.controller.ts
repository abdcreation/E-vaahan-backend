import { BadRequestException, Body, Controller, Get, Headers, Post, Query } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { IsInt, IsString, Max, Min, MinLength } from 'class-validator';
import { DataSource, In, Repository } from 'typeorm';
import { CurrentUser } from '../common/auth';
import { LedgerEntry, User } from '../entities';
import { WalletService } from './wallet.service';

class AddMoneyDto {
  @IsInt() @Min(10) @Max(100000) amount: number;
  @IsString() via: string;
}
class SendMoneyDto {
  @IsString() @MinLength(3) to: string;
  @IsInt() @Min(1) @Max(100000) amount: number;
}

@Controller('wallet')
export class WalletController {
  constructor(private wallet: WalletService, @InjectDataSource() private ds: DataSource, @InjectRepository(LedgerEntry) private ledger: Repository<LedgerEntry>, @InjectRepository(User) private users: Repository<User>) {}

  @Get()
  async get(@CurrentUser() u: User, @Query('limit') limit = '40') {
    const fresh = await this.users.findOneByOrFail({ id: u.id });
    const tx = await this.ledger.find({ where: { userId: u.id }, order: { createdAt: 'DESC' }, take: Math.min(Number(limit) || 40, 200) });
    return { balance: fresh.balance, transactions: tx.map((t) => ({ id: t.id, label: t.label, amount: t.amount, balanceAfter: t.balanceAfter, date: t.createdAt })) };
  }

  /**
   * Adds money. In this build it credits straight away so the app can be tested.
   * For real money, replace the body with: create a payment-gateway order, return its id, and credit
   * only from the gateway's signed webhook (never from the app's say-so).
   */
  @Post('add')
  async add(@CurrentUser() u: User, @Body() b: AddMoneyDto, @Headers('idempotency-key') key?: string) {
    const e = await this.ds.transaction((m) => this.wallet.credit(m, u.id, b.amount, `Added via ${b.via}`, undefined, key));
    return { balance: e.balanceAfter };
  }

  /** Sends money to another eVaahan user by mobile number. UPI IDs need the gateway and are refused for now. */
  @Post('send')
  async send(@CurrentUser() u: User, @Body() b: SendMoneyDto, @Headers('idempotency-key') key?: string) {
    const to = b.to.trim();
    if (!/^[6-9]\d{9}$/.test(to)) throw new BadRequestException('Enter the 10-digit mobile number of an eVaahan user. UPI transfers need the payment gateway.');
    if (to === u.mobile) throw new BadRequestException('You cannot send money to yourself.');
    const target = await this.users.findOneBy({ mobile: to });
    if (!target) throw new BadRequestException('No eVaahan account with this number.');
    const e = await this.ds.transaction(async (m) => {
      // Lock both accounts in id order first, so two people paying each other at once can't deadlock.
      await m.find(User, { where: { id: In([u.id, target.id]) }, order: { id: 'ASC' }, lock: { mode: 'pessimistic_write' } });
      const out = await this.wallet.debit(m, u.id, b.amount, `Sent to ${target.name}`, undefined, key);
      await this.wallet.credit(m, target.id, b.amount, `Received from ${u.name}`);
      return out;
    });
    return { balance: e.balanceAfter };
  }
}
