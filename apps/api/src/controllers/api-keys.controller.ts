import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../guards/auth.guard';
import { ApiKeyService } from '../services/api-key.service';

@Controller('api/api-keys')
@UseGuards(AuthGuard)
export class ApiKeysController {
  constructor(private readonly apiKeys: ApiKeyService) {}

  @Get()
  list(@Req() req: any) {
    return this.apiKeys.list(req.user.id);
  }

  @Post()
  create(@Req() req: any, @Body() body: any) {
    return this.apiKeys.create(req.user.id, body);
  }

  @Get(':id/config')
  config(@Req() req: any, @Param('id') id: string) {
    return this.apiKeys.getConfig(req.user.id, id);
  }

  @Post(':id/ccswitch/convert')
  ccswitch(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.apiKeys.convertCcswitch(req.user.id, id, body.config);
  }

  @Post(':id/regenerate')
  regenerate(@Req() req: any, @Param('id') id: string) {
    return this.apiKeys.regenerate(req.user.id, id);
  }

  @Patch(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.apiKeys.update(req.user.id, id, body);
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id') id: string) {
    return this.apiKeys.remove(req.user.id, id);
  }
}

@Controller('api/key-projects')
@UseGuards(AuthGuard)
export class ApiKeyProjectsController {
  constructor(private readonly apiKeys: ApiKeyService) {}

  @Get()
  list(@Req() req: any) {
    return this.apiKeys.listProjects(req.user.id);
  }

  @Post()
  create(@Req() req: any, @Body() body: any) {
    return this.apiKeys.createProject(req.user.id, body);
  }

  @Patch(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.apiKeys.updateProject(req.user.id, id, body);
  }

  @Delete(':id')
  remove(@Req() req: any, @Param('id') id: string) {
    return this.apiKeys.removeProject(req.user.id, id);
  }
}
