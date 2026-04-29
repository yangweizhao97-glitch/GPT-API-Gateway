import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AdminController } from './controllers/admin.controller';
import { ApiKeyProjectsController, ApiKeysController } from './controllers/api-keys.controller';
import { AuthController } from './controllers/auth.controller';
import { GatewayController } from './controllers/gateway.controller';
import { UserController } from './controllers/user.controller';
import { PrismaService } from './prisma.service';
import { ApiKeyService } from './services/api-key.service';
import { AuthService } from './services/auth.service';
import { BillingService } from './services/billing.service';
import { GatewayService } from './services/gateway.service';
import { UpstreamKeyService } from './services/upstream-key.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../../.env', '.env'] }),
    JwtModule.register({ global: true }),
  ],
  controllers: [AuthController, UserController, ApiKeysController, ApiKeyProjectsController, AdminController, GatewayController],
  providers: [PrismaService, AuthService, ApiKeyService, BillingService, GatewayService, UpstreamKeyService],
})
export class AppModule {}
