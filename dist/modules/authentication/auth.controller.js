"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthController = void 0;
const openapi = require("@nestjs/swagger");
const common_1 = require("@nestjs/common");
const auth_service_1 = require("./auth.service");
const register_dto_1 = require("./dto/register.dto");
const config_1 = require("@nestjs/config");
const login_dto_1 = require("./dto/login.dto");
const forget_password_dto_1 = require("./dto/forget-password.dto");
const reset_password_dto_1 = require("./dto/reset-password.dto");
const throttler_1 = require("@nestjs/throttler");
const swagger_1 = require("@nestjs/swagger");
const REFRESH_COOKIE = "refresh_token";
const COOKIE_PATH = "/api/v1/auth";
let AuthController = class AuthController {
    authService;
    config;
    constructor(authService, config) {
        this.authService = authService;
        this.config = config;
    }
    register(dto) {
        return this.authService.register(dto);
    }
    verifyEmail(dto) {
        return this.authService.verifyEmail(dto.token);
    }
    async login(dto, res) {
        const { session, user } = await this.authService.login(dto);
        this.setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
        return { accessToken: session.accessToken, user };
    }
    async refresh(req, res) {
        const raw = req.cookies?.[REFRESH_COOKIE];
        if (typeof raw !== "string" || !raw) {
            throw new common_1.UnauthorizedException();
        }
        const session = await this.authService.refresh(raw);
        this.setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
        return { accessToken: session.accessToken };
    }
    forgetPassword(dto) {
        return this.authService.forgetPassword(dto.email);
    }
    async resetPassword(dto, res) {
        const result = await this.authService.resetPassword(dto.token, dto.password);
        res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
        return result;
    }
    async logout(req, res) {
        const raw = req.cookies?.[REFRESH_COOKIE];
        if (typeof raw === "string" && raw)
            await this.authService.logout(raw);
        res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH });
    }
    setRefreshCookie(res, token, expires) {
        res.cookie(REFRESH_COOKIE, token, {
            httpOnly: true,
            secure: this.config.get("NODE_ENV") === "production",
            sameSite: "lax",
            path: COOKIE_PATH,
            expires,
        });
    }
};
exports.AuthController = AuthController;
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 5, ttl: 60 * 60_000 } }),
    (0, common_1.Post)("register"),
    openapi.ApiResponse({ status: 201 }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [register_dto_1.RegisterDto]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "register", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 15 * 60_000 } }),
    (0, common_1.Post)("verify-email"),
    (0, common_1.HttpCode)(200),
    openapi.ApiResponse({ status: 200 }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [register_dto_1.VerifyEmailDto]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "verifyEmail", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 20, ttl: 15 * 60_000 } }),
    (0, common_1.Post)("login"),
    (0, common_1.HttpCode)(200),
    openapi.ApiResponse({ status: 200 }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [login_dto_1.LoginDto, Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "login", null);
__decorate([
    (0, common_1.Post)("refresh"),
    (0, common_1.HttpCode)(200),
    openapi.ApiResponse({ status: 200 }),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "refresh", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 5, ttl: 15 * 60_000 } }),
    (0, common_1.Post)("forget-password"),
    (0, common_1.HttpCode)(200),
    openapi.ApiResponse({ status: 200 }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [forget_password_dto_1.ForgetPasswordDto]),
    __metadata("design:returntype", void 0)
], AuthController.prototype, "forgetPassword", null);
__decorate([
    (0, throttler_1.Throttle)({ default: { limit: 10, ttl: 15 * 60_000 } }),
    (0, common_1.Post)("reset-password"),
    (0, common_1.HttpCode)(200),
    openapi.ApiResponse({ status: 200 }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reset_password_dto_1.ResetPasswordDto, Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "resetPassword", null);
__decorate([
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Post)("logout"),
    (0, common_1.HttpCode)(204),
    openapi.ApiResponse({ status: 204 }),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AuthController.prototype, "logout", null);
exports.AuthController = AuthController = __decorate([
    (0, swagger_1.ApiTags)("auth"),
    (0, common_1.Controller)("auth"),
    __metadata("design:paramtypes", [auth_service_1.AuthService,
        config_1.ConfigService])
], AuthController);
//# sourceMappingURL=auth.controller.js.map