// Database tables. Money is stored as whole rupees (integers), the same as the app.
// If paise are needed later (UPI gateways settle in paise), multiply by 100 at the gateway edge.
import { Check, Column, CreateDateColumn, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

@Entity('users')
@Check('"balance" >= 0')
export class User {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index({ unique: true }) @Column() mobile: string;
  @Column() name: string;
  @Column() role: string;
  @Column({ default: 'Salt Lake, Kolkata' }) area: string;
  /** Garages, sellers and towing partners: the name customers see. Jobs/orders for this name reach this user. */
  @Column({ type: 'varchar', nullable: true }) businessName: string | null;
  @Column({ type: 'int', default: 0 }) balance: number;
  @Column({ type: 'varchar', nullable: true }) rsaPlan: string | null;
  @CreateDateColumn() createdAt: Date;
}

@Entity('otp_codes')
export class OtpCode {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column() mobile: string;
  @Column() codeHash: string;
  @Column({ type: 'timestamptz' }) expiresAt: Date;
  @Column({ type: 'int', default: 0 }) tries: number;
  @Column({ type: 'timestamptz', nullable: true }) usedAt: Date | null;
  @CreateDateColumn() createdAt: Date;
}

@Entity('ledger')
@Unique(['userId', 'idempotencyKey'])
export class LedgerEntry {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column('uuid') userId: string;
  /** Positive = money in, negative = money out. */
  @Column({ type: 'int' }) amount: number;
  @Column({ type: 'int' }) balanceAfter: number;
  @Column() label: string;
  /** What this entry belongs to, e.g. an order or job code. */
  @Column({ type: 'varchar', nullable: true }) ref: string | null;
  /** Lets a client retry a payment safely: the same key never charges twice. */
  @Column({ type: 'varchar', nullable: true }) idempotencyKey: string | null;
  @CreateDateColumn() createdAt: Date;
}

@Entity('vehicles')
@Unique(['userId', 'reg'])
export class Vehicle {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column('uuid') userId: string;
  @Column() reg: string;
  @Column() model: string;
  @Column() cat: string;
  @Column({ default: 'Private' }) use: string;
  @Column() fuel: string;
  @Column({ type: 'int' }) year: number;
  @Column({ type: 'int', default: 0 }) km: number;
  @Column({ default: '—' }) ins: string;
  @Column({ default: '—' }) puc: string;
  @Column({ default: 'ok' }) pucSt: string;
  /** permit, fitness, capacity, driver for commercial vehicles. */
  @Column({ type: 'jsonb', default: {} }) extra: Record<string, string>;
}

@Entity('documents')
export class DocumentRec {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column('uuid') userId: string;
  @Column() name: string;
  @Column() vehicleReg: string;
  @Column() category: string;
  @Column() expiry: string;
  @Column({ default: 'ok' }) status: string;
}

@Entity('fastag_tags')
@Unique(['userId', 'reg'])
export class FastagTag {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column('uuid') userId: string;
  @Column() reg: string;
  @Column() tagId: string;
  @Column({ type: 'int', default: 0 }) balance: number;
}

@Entity('challans')
export class Challan {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index() @Column('uuid') userId: string;
  @Column() ref: string;
  @Column() reg: string;
  @Column() offence: string;
  @Column({ type: 'int' }) amount: number;
  @Column() date: string;
  @Column({ default: 'Pending' }) status: string;
}

@Entity('products')
export class Product {
  @PrimaryColumn({ type: 'int' }) id: number;
  @Column() name: string;
  @Column() sub: string;
  @Column() brand: string;
  @Column({ type: 'int' }) price: number;
  @Column({ type: 'int' }) mrp: number;
  @Column({ type: 'int', default: 0 }) installFee: number;
  @Column() warranty: string;
  @Column() quality: string;
  @Column({ type: 'float' }) rating: number;
  @Column({ type: 'int' }) reviews: number;
  @Column({ type: 'jsonb' }) fit: string[];
  @Column({ type: 'jsonb' }) spec: [string, string][];
  /** Seller's business name. Orders reach the seller user with this businessName. */
  @Index() @Column() seller: string;
  @Column({ type: 'int' }) deliveryDays: number;
  @Column() icon: string;
  @Column({ type: 'varchar', nullable: true }) partNo: string | null;
}

@Entity('service_jobs')
export class ServiceJob {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index({ unique: true }) @Column() code: string;
  @Index() @Column('uuid') userId: string;
  @Column() customerName: string;
  @Column() vehicleReg: string;
  @Column() model: string;
  @Column() task: string;
  @Index() @Column() garage: string;
  @Column() mode: string;
  /** Index into SERVICE_STEPS. */
  @Column({ type: 'int', default: 0 }) step: number;
  @Column({ type: 'jsonb', nullable: true }) estimate: [string, number][] | null;
  @Column({ type: 'int', default: 0 }) paid: number;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index({ unique: true }) @Column() code: string;
  @Index() @Column('uuid') userId: string;
  @Column() customerName: string;
  @Column({ type: 'int' }) productId: number;
  @Column() name: string;
  @Column({ type: 'int' }) qty: number;
  @Column({ type: 'int' }) parts: number;
  @Column({ type: 'int' }) labour: number;
  @Column({ type: 'int', default: 0 }) discount: number;
  /** Exactly what the customer was charged for this line. A cancel refunds this and nothing else. */
  @Column({ type: 'int' }) paid: number;
  @Column() mode: string;
  @Column({ default: '' }) who: string;
  @Index() @Column() seller: string;
  @Column() vehicleReg: string;
  @Column({ type: 'int', default: 0 }) step: number;
  @Column({ default: false }) cancelled: boolean;
  @CreateDateColumn() createdAt: Date;
}

@Entity('sos_requests')
export class SosRequest {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Index({ unique: true }) @Column() code: string;
  @Index() @Column('uuid') userId: string;
  @Column() customerName: string;
  @Column() mobile: string;
  @Column() service: string;
  @Column() option: string;
  @Column() vehicleReg: string;
  @Column() area: string;
  @Column({ type: 'int', default: 0 }) fee: number;
  @Column({ type: 'int' }) eta: number;
  @Column({ type: 'int', default: 0 }) step: number;
  @Column({ type: 'varchar', nullable: true }) partner: string | null;
  @Column({ default: false }) cancelled: boolean;
  @CreateDateColumn() createdAt: Date;
}

export const ENTITIES = [User, OtpCode, LedgerEntry, Vehicle, DocumentRec, FastagTag, Challan, Product, ServiceJob, Order, SosRequest];
