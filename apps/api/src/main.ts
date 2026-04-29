import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { ProxyAgent, setGlobalDispatcher } from 'undici';
import { AppModule } from './app.module';

function configureFetchProxy() {
  const proxyUrl = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY;
  if (proxyUrl) setGlobalDispatcher(new ProxyAgent(proxyUrl));
}

async function bootstrap() {
  configureFetchProxy();
  const app = await NestFactory.create(AppModule, { cors: true });
  const config = app.get(ConfigService);
  const configuredOrigin = config.get<string>('WEB_ORIGIN');
  const allowedOrigins = new Set([
    configuredOrigin,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ].filter(Boolean));
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) callback(null, true);
      else callback(null, false);
    },
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(config.get<number>('PORT') ?? 4000);
}

void bootstrap();
