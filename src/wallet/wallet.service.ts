import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { LedgerEntry, User } from '../entities';

/**
 * The only place that changes a balance. Every change:
 *  - runs inside the caller's database transaction,
 *  - locks the user's row first, so two payments at once can't both pass the balance check,
 *  - writes a ledger line, so balance always equals the sum of the ledger.
 */
@Injectable()
export class WalletService {
  constructor(@InjectDataSource() private ds: DataSource) {}

  async debit(m: EntityManager, userId: string, amount: number, label: string, ref?: string, idempotencyKey?: string) {
    this.checkAmount(amount);
    await this.guardRetry(m, userId, idempotencyKey);
    const u = await this.lock(m, userId);
    if (u.balance < amount) throw new BadRequestException(`Not enough balance. You need ₹${amount.toLocaleString('en-IN')} but have ₹${u.balance.toLocaleString('en-IN')}. Add money first.`);
    return this.apply(m, u, -amount, label, ref, idempotencyKey);
  }

  async credit(m: EntityManager, userId: string, amount: number, label: string, ref?: string, idempotencyKey?: string) {
    this.checkAmount(amount);
    await this.guardRetry(m, userId, idempotencyKey);
    const u = await this.lock(m, userId);
    return this.apply(m, u, amount, label, ref, idempotencyKey);
  }

  private checkAmount(amount: number) {
    if (!Number.isInteger(amount) || amount <= 0) throw new BadRequestException('Enter a whole-rupee amount above zero.');
  }
  private async lock(m: EntityManager, userId: string) {
    const u = await m.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
    if (!u) throw new BadRequestException('Account not found.');
    return u;
  }
  private async guardRetry(m: EntityManager, userId: string, key?: string) {
    if (key && (await m.exists(LedgerEntry, { where: { userId, idempotencyKey: key } }))) throw new ConflictException('This payment was already processed.');
  }
  private async apply(m: EntityManager, u: User, delta: number, label: string, ref?: string, idempotencyKey?: string) {
    u.balance += delta;
    await m.save(User, u);
    return m.save(LedgerEntry, m.create(LedgerEntry, { userId: u.id, amount: delta, balanceAfter: u.balance, label, ref: ref ?? null, idempotencyKey: idempotencyKey ?? null }));
  }
}
