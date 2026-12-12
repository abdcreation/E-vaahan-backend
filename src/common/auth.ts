import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../entities';

export const Public = () => SetMetadata('public', true);
/** Only these roles may call the route. Without it, any signed-in user may. */
export const Roles = (...roles: string[]) => SetMetadata('roles', roles);
export const CurrentUser = createParamDecorator((_d: unknown, ctx: ExecutionContext): User => ctx.switchToHttp().getRequest().user);

/** Every route needs a valid token unless marked @Public(). The user is re-read from the database on each request, so a role change or deletion applies at once. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private jwt: JwtService, @InjectRepository(User) private users: Repository<User>) {}

  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>('public', [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) throw new UnauthorizedException('Sign in first.');
    let sub: unknown;
    try {
      const p = await this.jwt.verifyAsync<{ sub?: string; purpose?: string }>(token);
      // Only real session tokens count. A signup token (purpose set, no subject) must never act as a login.
      sub = p.purpose ? undefined : p.sub;
    } catch {
      throw new UnauthorizedException('Your session has expired. Sign in again.');
    }
    if (typeof sub !== 'string' || !/^[0-9a-f-]{36}$/i.test(sub)) throw new UnauthorizedException('Sign in first.');
    const user = await this.users.findOneBy({ id: sub });
    if (!user) throw new UnauthorizedException('Account not found.');
    req.user = user;

    const roles = this.reflector.getAllAndOverride<string[] | undefined>('roles', [ctx.getHandler(), ctx.getClass()]);
    if (roles && !roles.includes(user.role)) throw new ForbiddenException('Your role cannot do this.');
    return true;
  }
}
