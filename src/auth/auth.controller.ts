import { Body, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsOptional, IsString, Length, Matches, MinLength } from 'class-validator';
import { Repository } from 'typeorm';
import { CurrentUser, Public, Roles } from '../common/auth';
import { ALL_ROLES, isStaff } from '../common/roles';
import { User } from '../entities';
import { DEMO_BUSINESS } from '../seed/seed.service';
import { AuthService } from './auth.service';

const MOBILE = /^[6-9]\d{9}$/;
class RequestOtpDto { @Matches(MOBILE, { message: 'Enter a 10-digit Indian mobile number.' }) mobile: string; }
class VerifyOtpDto {
  @Matches(MOBILE) mobile: string;
  @Length(6, 6) @Matches(/^\d{6}$/) code: string;
}
class RegisterDto {
  @IsString() signupToken: string;
  @IsString() @MinLength(2) name: string;
  @IsIn(ALL_ROLES) role: string;
}
class UpdateMeDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() @MinLength(2) area?: string;
  @IsOptional() @IsIn(ALL_ROLES) role?: string;
}
class SetRoleDto { @IsIn(ALL_ROLES) role: string; }
class SetBusinessDto { @IsString() @MinLength(2) businessName: string; }

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('otp/request')
  request(@Body() b: RequestOtpDto) { return this.auth.requestOtp(b.mobile); }

  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('otp/verify')
  verify(@Body() b: VerifyOtpDto) { return this.auth.verifyOtp(b.mobile, b.code); }

  @Public() @Post('register')
  register(@Body() b: RegisterDto) { return this.auth.register(b.signupToken, b.name, b.role); }
}

@Controller('me')
export class MeController {
  constructor(private cfg: ConfigService, private auth: AuthService, @InjectRepository(User) private users: Repository<User>) {}

  @Get() me(@CurrentUser() u: User) { return this.auth.view(u); }

  @Patch()
  async update(@CurrentUser() u: User, @Body() b: UpdateMeDto) {
    // Only the changed columns are written: saving the whole user would overwrite a balance changed by a payment at the same moment.
    const changes: Partial<Pick<User, 'name' | 'area' | 'role' | 'businessName'>> = {};
    if (b.name) changes.name = b.name.trim();
    if (b.area) changes.area = b.area.trim();
    if (b.role && b.role !== u.role) {
      if (this.cfg.get('ALLOW_ROLE_SWITCH') !== 'true') throw new ForbiddenException('Roles are changed by eVaahan after verification.');
      changes.role = b.role;
      changes.businessName = this.cfg.get('DEMO_SEED') === 'true' ? DEMO_BUSINESS[b.role] ?? null : null;
    }
    if (Object.keys(changes).length) await this.users.update({ id: u.id }, changes);
    return this.auth.view(await this.users.findOneByOrFail({ id: u.id }));
  }
}

/** Real role and business assignment: done by staff after checking the person (KYC), never by the user. */
@Controller('admin/users')
@Roles('admin', 'superadmin')
export class AdminUsersController {
  constructor(@InjectRepository(User) private users: Repository<User>) {}

  private async find(id: string) {
    const t = await this.users.findOneBy({ id });
    if (!t) throw new NotFoundException('User not found.');
    return t;
  }

  @Patch(':id/role') @Roles('superadmin')
  async role(@Param('id') id: string, @Body() b: SetRoleDto) {
    const t = await this.find(id);
    await this.users.update({ id: t.id }, { role: b.role });
    return { id: t.id, role: b.role };
  }

  @Patch(':id/business')
  async business(@Param('id') id: string, @Body() b: SetBusinessDto) {
    const t = await this.find(id);
    if (isStaff(t.role)) throw new ForbiddenException('Staff accounts have no business listing.');
    const businessName = b.businessName.trim();
    await this.users.update({ id: t.id }, { businessName });
    return { id: t.id, businessName };
  }
}
