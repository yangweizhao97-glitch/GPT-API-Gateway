import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { ProxyAgent, setGlobalDispatcher } from 'undici';
import { AppModule } from './app.module';
import { ProductionExceptionFilter } from './filters/production-exception.filter';

function configureFetchProxy() {
  const proxyUrl = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY;
  if (proxyUrl) setGlobalDispatcher(new ProxyAgent(proxyUrl));
}

async function bootstrap() {
  configureFetchProxy();
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const config = app.get(ConfigService);
  validateRuntimeConfig(config);
  const configuredOrigin = config.get<string>('WEB_ORIGIN');
  const isProduction = config.get<string>('NODE_ENV') === 'production';
  const allowedOrigins = new Set(
    [
      configuredOrigin,
      ...(!isProduction ? ['http://localhost:3000', 'http://127.0.0.1:3000'] : []),
    ].filter(Boolean),
  );
  const bodyLimit = config.get<string>('REQUEST_BODY_LIMIT') ?? '1mb';
  app.use(json({ limit: bodyLimit }));
  app.use(urlencoded({ extended: true, limit: bodyLimit }));
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) callback(null, true);
      else callback(null, false);
    },
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new ProductionExceptionFilter());
  await app.listen(config.get<number>('PORT') ?? 4000);
}

void bootstrap();

function validateRuntimeConfig(config: ConfigService) {
  const isProduction = config.get<string>('NODE_ENV') === 'production';
  if (!isProduction) return;

  const jwtSecret = config.get<string>('JWT_SECRET');
  const encryptionSecret = config.get<string>('SECRET_ENCRYPTION_KEY');
  const weakSecrets = new Set(['dev-secret', 'dev-encryption-secret', 'change-me-in-production']);
  if (!jwtSecret || weakSecrets.has(jwtSecret) || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be configured with a strong production value');
  }
  if (!encryptionSecret || weakSecrets.has(encryptionSecret) || encryptionSecret.length < 32 || encryptionSecret === jwtSecret) {
    throw new Error('SECRET_ENCRYPTION_KEY must be a strong value different from JWT_SECRET');
  }
  if (config.get<string>('ENABLE_TEST_RECHARGE') !== 'false') {
    throw new Error('ENABLE_TEST_RECHARGE must be false in production');
  }
  if (!config.get<string>('WEB_ORIGIN')) {
    throw new Error('WEB_ORIGIN must be configured in production');
  }
}
