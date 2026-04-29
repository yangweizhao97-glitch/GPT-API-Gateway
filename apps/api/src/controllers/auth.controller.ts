import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../guards/auth.guard';
import { AuthService, sanitizeUser } from '../services/auth.service';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Body() body: any) {
    return this.auth.register(body.email, body.password, body.name);
  }

  @Post('login')
  login(@Body() body: any) {
    return this.auth.login(body.email, body.password);
  }

  @Post('logout')
  logout() {
    return { ok: true };
  }

  @Post('refresh')
  refresh() {
    return { ok: false, message: 'Refresh tokens are not enabled in MVP' };
  }

  @Post('send-email-code')
  sendEmailCode() {
    return { ok: true, message: 'Email verification is stubbed for local MVP' };
  }

  @Post('verify-email')
  verifyEmail() {
    return { ok: true };
  }

  @Post('forgot-password')
  forgotPassword() {
    return { ok: true, message: 'Password reset email is stubbed for local MVP' };
  }

  @Post('reset-password')
  resetPassword() {
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Req() req: any) {
    return sanitizeUser(req.user);
  }
}

