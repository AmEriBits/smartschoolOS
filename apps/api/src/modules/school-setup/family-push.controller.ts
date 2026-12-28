import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { Type } from "class-transformer";
import { IsString, MaxLength, ValidateNested } from "class-validator";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { FamilyPushService } from "./family-push.service";

class PushKeysDto {
  @IsString() @MaxLength(200) p256dh!: string;
  @IsString() @MaxLength(100) auth!: string;
}
class SubscribeDto {
  @IsString() @MaxLength(2048) endpoint!: string;
  @ValidateNested() @Type(() => PushKeysDto) keys!: PushKeysDto;
}
class UnsubscribeDto { @IsString() @MaxLength(2048) endpoint!: string; }

@Controller("parent/push")
@UseGuards(SupabaseAuthGuard)
export class FamilyPushController {
  constructor(private readonly push: FamilyPushService) {}
  @Get("config") config() { return this.push.publicKey(); }
  @Post("subscribe") subscribe(@Req() req: AuthenticatedRequest, @Body() body: SubscribeDto) { return this.push.subscribe(req.user, body); }
  @Post("unsubscribe") unsubscribe(@Req() req: AuthenticatedRequest, @Body() body: UnsubscribeDto) { return this.push.unsubscribe(req.user, body.endpoint); }
}
