import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Challan, DocumentRec, FastagTag, LedgerEntry, Product, User, Vehicle } from '../entities';
import sample from './sample.json';

/** Business names given to test users so the hand-offs have someone on the other side. */
export const DEMO_BUSINESS: Record<string, string> = {
  garage: 'Auto Care Garage',
  mechanic: 'Kartik Pal',
  parts: 'Mullick Auto Spares',
  tools: 'AutoMart Kolkata',
  towing: 'Raju Towing Services',
};

@Injectable()
export class SeedService implements OnModuleInit {
  constructor(@InjectDataSource() private ds: DataSource) {}

  /** The product catalogue is reference data every deployment needs, so it is loaded once at start-up. */
  async onModuleInit() {
    const repo = this.ds.getRepository(Product);
    if ((await repo.count()) > 0) return;
    await repo.save(
      (sample.products as any[]).map((p) =>
        repo.create({
          id: p.id, name: p.n, sub: p.sub, brand: p.brand, price: p.p, mrp: p.mrp, installFee: p.ins ?? 0, warranty: p.war, quality: p.q,
          rating: p.r, reviews: p.rv, fit: p.fit, spec: p.spec, seller: p.s, deliveryDays: p.del, icon: p.ic, partNo: p.pn ?? null,
        }),
      ),
    );
  }

  /** Test accounts only (DEMO_SEED=true): sample vehicles, documents, FASTags, challans and a starting balance. */
  async seedDemoUser(m: EntityManager, u: User) {
    for (const v of sample.veh as any[]) {
      const { reg, model, cat, use, fuel, year, km, ins, puc, pucSt, ...extra } = v;
      await m.save(Vehicle, m.create(Vehicle, { userId: u.id, reg, model, cat, use, fuel, year, km, ins, puc, pucSt, extra }));
    }
    for (const d of sample.docs as any[]) await m.save(DocumentRec, m.create(DocumentRec, { userId: u.id, name: d.n, vehicleReg: d.v === 'Self' ? '' : d.v, category: d.c, expiry: d.exp, status: d.st }));
    for (const t of sample.tags as any[]) await m.save(FastagTag, m.create(FastagTag, { userId: u.id, reg: t.reg, tagId: t.id, balance: t.bal }));
    for (const c of sample.challans as any[]) await m.save(Challan, m.create(Challan, { userId: u.id, ref: c.id, reg: c.reg, offence: c.o, amount: c.a, date: c.d, status: c.st }));
    u.balance = 12450;
    await m.save(User, u);
    await m.save(LedgerEntry, m.create(LedgerEntry, { userId: u.id, amount: 12450, balanceAfter: 12450, label: 'Demo starting balance', ref: null, idempotencyKey: null }));
  }
}
