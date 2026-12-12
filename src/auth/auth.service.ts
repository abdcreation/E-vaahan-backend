import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { DataSource, MoreThan, Repository } from 'typeorm';
import { ALL_ROLES, isStaff } from '../common/roles';
import { OtpCode, User } from '../entities';
import { DEMO_BUSINESS, SeedService } from '../seed/seed.service';
import { SmsService } from './sms.service';

const OTP_TTL_MS = 5 * 60_000;
const MAX_TRIES = 5;

@Injectable()
export class AuthService {
  private log = new Logger('Auth');
  constructor(
    private cfg: ConfigService,
    private jwt: JwtService,
    private seed: SeedService,
    private sms: SmsService,
    @InjectDataSource() private ds: DataSource,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(OtpCode) private otps: Repository<OtpCode>,
  ) {}

  private flag = (k: string) => this.cfg.get<string>(k) === 'true';
  private hash(mobile: string, code: string) {
    return createHmac('sha256', this.cfg.getOrThrow<string>('JWT_SECRET')).update(`${mobile}:${code}`).digest('hex');
  }

  /** Sends a 6-digit code to the user's phone by SMS (see SMS_PROVIDER). */
  async requestOtp(mobile: string) {
    const cooldown = Number(this.cfg.get('OTP_COOLDOWN_SECONDS') ?? 30) * 1000;
    const last = await this.otps.findOne({ where: { mobile }, order: { createdAt: 'DESC' } });
    if (cooldown && last && Date.now() - last.createdAt.getTime() < cooldown) {
      throw new HttpException('Wait a little before asking for another code.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const code = String(randomInt(100000, 1000000));
    await this.otps.save(this.otps.create({ mobile, codeHash: this.hash(mobile, code), expiresAt: new Date(Date.now() + OTP_TTL_MS), tries: 0, usedAt: null }));
    if (this.sms.enabled) await this.sms.sendOtp(mobile, code);
    if (this.flag('OTP_DEV_ECHO')) return { sent: true, devCode: code };
    this.log.log(`OTP issued for ${mobile.slice(0, 2)}••••••${mobile.slice(-2)}`);
    return { sent: true };
  }

  /** Checks the code. Existing user: signed in. New user: a short-lived signup token to finish registering. */
  async verifyOtp(mobile: string, code: string) {
    const o = await this.otps.findOne({ where: { mobile, expiresAt: MoreThan(new Date()) }, order: { createdAt: 'DESC' } });
    if (!o || o.usedAt) throw new UnauthorizedException('This code has expired. Request a new one.');
    if (o.tries >= MAX_TRIES) throw new UnauthorizedException('Too many wrong tries. Request a new code.');
    const ok = (() => {
      const a = Buffer.from(this.hash(mobile, code)), b = Buffer.from(o.codeHash);
      return a.length === b.length && timingSafeEqual(a, b);
    })();
    if (!ok) {
      o.tries += 1;
      await this.otps.save(o);
      throw new UnauthorizedException(`Wrong code. ${Math.max(MAX_TRIES - o.tries, 0)} tries left.`);
    }
    o.usedAt = new Date();
    await this.otps.save(o);
    const user = await this.users.findOneBy({ mobile });
    if (user) return { newUser: false, token: await this.sessionToken(user), user: this.view(user) };
    return { newUser: true, signupToken: await this.jwt.signAsync({ mobile, purpose: 'signup' }, { expiresIn: '15m' }) };
  }

  async register(signupToken: string, name: string, role: string) {
    let mobile: string;
    try {
      const p = await this.jwt.verifyAsync<{ mobile: string; purpose: string }>(signupToken);
      if (p.purpose !== 'signup') throw new Error();
      mobile = p.mobile;
    } catch {
      throw new UnauthorizedException('Verify your mobile number again.');
    }
    if (!ALL_ROLES.includes(role)) throw new BadRequestException('Unknown role.');
    // Staff roles are never self-chosen outside test builds.
    if (isStaff(role) && !this.flag('ALLOW_ROLE_SWITCH')) throw new ForbiddenException('This role is given by eVaahan.');
    if (await this.users.existsBy({ mobile })) throw new BadRequestException('This number already has an account.');
    const user = await this.ds.transaction(async (m) => {
      const u = await m.save(User, m.create(User, { mobile, name: name.trim(), role, balance: 0, businessName: this.flag('DEMO_SEED') ? DEMO_BUSINESS[role] ?? null : null }));
      if (this.flag('DEMO_SEED')) await this.seed.seedDemoUser(m, u);
      return u;
    });
    return { token: await this.sessionToken(user), user: this.view(user) };
  }

  sessionToken(u: User) {
    return this.jwt.signAsync({ sub: u.id });
  }
  view(u: User) {
    return { id: u.id, mobile: u.mobile, name: u.name, role: u.role, area: u.area, businessName: u.businessName, balance: u.balance, rsaPlan: u.rsaPlan };
  }
}
