"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@nestjs/core");
const app_module_1 = require("./app.module");
const config_1 = require("@nestjs/config");
const helmet_1 = __importDefault(require("helmet"));
const common_1 = require("@nestjs/common");
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const swagger_1 = require("@nestjs/swagger");
async function bootstrap() {
    const app = await core_1.NestFactory.create(app_module_1.AppModule, {
        rawBody: true,
        instrument: app_module_1.ObserveInstrument,
    });
    const config = app.get(config_1.ConfigService);
    if (config.get("NODE_ENV") === "production") {
        app.set("trust proxy", 1);
    }
    app.use((0, helmet_1.default)());
    app.use((0, cookie_parser_1.default)());
    app.enableShutdownHooks();
    app.enableCors({
        origin: config.getOrThrow("FRONTEND_URL"),
        credentials: true,
    });
    app.setGlobalPrefix("api/v1");
    app.useGlobalPipes(new common_1.ValidationPipe({ whitelist: true, transform: true }));
    const swaggerConfig = new swagger_1.DocumentBuilder()
        .setTitle("Circlepot API")
        .setDescription("Savings circles and solo savings with Paystack")
        .setVersion("1.0")
        .addBearerAuth()
        .build();
    swagger_1.SwaggerModule.setup("docs", app, swagger_1.SwaggerModule.createDocument(app, swaggerConfig));
    await app.listen(config.getOrThrow("PORT"), "0.0.0.0");
}
void bootstrap();
//# sourceMappingURL=main.js.map