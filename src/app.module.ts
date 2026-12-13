import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminUsersController, AuthController, MeController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { SmsService } from './auth/sms.service';
import { AuthGuard, Public } from './common/auth';
import { validateEnv } from './config';
import { ENTITIES } from './entities';
import { IraController } from './ira/ira.controller';
import { PlacesController } from './places/places.controller';
import { SeedService } from './seed/seed.service';
import { ServiceController } from './service/service.controller';
import { ShopController } from './shop/shop.controller';
import { SosController } from './sos/sos.controller';
import { ChallansController, DocumentsController, FastagController, VehiclesController } from './vehicles/vehicles.controller';
import { WalletController } from './wallet/wallet.controller';
import { WalletService } from './wallet/wallet.service';

@Controller('health')
class HealthController {
  @Public() @Get() ok() { return { ok: true }; }
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 120 }], skipIf: () => process.env.NODE_ENV === 'test' }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        type: 'postgres' as const,
        url: cfg.getOrThrow<string>('DATABASE_URL'),
        entities: ENTITIES,
        synchronize: cfg.get('DB_SYNCHRONIZE') === 'true',
      }),
    }),
    TypeOrmModule.forFeature(ENTITIES),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({ secret: cfg.getOrThrow<string>('JWT_SECRET'), signOptions: { expiresIn: (cfg.get('JWT_EXPIRES_IN') ?? '7d') as any } }),
    }),
  ],
  controllers: [HealthController, AuthController, MeController, AdminUsersController, WalletController, VehiclesController, DocumentsController, FastagController, ChallansController, ServiceController, ShopController, SosController, PlacesController, IraController],
  providers: [AuthService, SmsService, WalletService, SeedService, { provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
