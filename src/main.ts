import { NestFactory } from "@nestjs/core";
import { AppModule, ObserveInstrument } from "./app.module";
import { ConfigService } from "@nestjs/config";
import helmet from "helmet";
import { ValidationPipe } from "@nestjs/common";
import cookieParser from "cookie-parser";
import { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    instrument: ObserveInstrument,
  });
  const config = app.get(ConfigService);

  if (config.get("NODE_ENV") === "production") {
    app.set("trust proxy", 1); // trust exactly one proxy (Render)
  }

  app.use(helmet());
  app.use(cookieParser());
  app.enableShutdownHooks();
  app.enableCors({
    origin: config.getOrThrow<string>("FRONTEND_URL"),
    credentials: true,
  });
  app.setGlobalPrefix("api/v1");
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  const swaggerConfig = new DocumentBuilder()
    .setTitle("Circlepot API")
    .setDescription("Savings circles and solo savings with Paystack")
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    "docs",
    app,
    SwaggerModule.createDocument(app, swaggerConfig)
  );

  await app.listen(config.getOrThrow<number>("PORT"), "0.0.0.0");
}
void bootstrap();
