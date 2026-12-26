import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import { IsOptional, IsUUID, MaxLength, MinLength, IsString } from "class-validator";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { NotificationEmailService } from "../schools/notification-email.service";
import { FamilyInboxService } from "./family-inbox.service";

class InboxQuery { @IsOptional() @IsUUID() cursor?: string; }
class AppealBody { @IsString() @MinLength(8) @MaxLength(2000) statement!: string; }
class ReviewBody { @IsString() @MinLength(8) @MaxLength(2000) response!: string; }

@Controller()
@UseGuards(SupabaseAuthGuard)
export class FamilyInboxController {
  constructor(private readonly inbox: FamilyInboxService, private readonly emails: NotificationEmailService) {}
  @Get("parent/inbox") list(@Req() req: AuthenticatedRequest, @Query() query: InboxQuery) { return this.inbox.list(req.user, query.cursor); }
  @Post("parent/inbox/:id/read") read(@Req() req: AuthenticatedRequest, @Param("id", new ParseUUIDPipe()) id: string) { return this.inbox.respond(req.user, id, "read"); }
  @Post("parent/inbox/:id/acknowledge") acknowledge(@Req() req: AuthenticatedRequest, @Param("id", new ParseUUIDPipe()) id: string) { return this.inbox.respond(req.user, id, "acknowledge"); }
  @Post("parent/inbox/:id/appeal") appeal(@Req() req: AuthenticatedRequest, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: AppealBody) { return this.inbox.respond(req.user, id, "appeal", body.statement); }
  @Get("schools/:slug/family-messages") schoolMessages(@Req() req: AuthenticatedRequest, @Param("slug") slug: string) { return this.inbox.schoolMessages(slug, req.user); }
  @Get("schools/:slug/family-appeals") schoolList(@Req() req: AuthenticatedRequest, @Param("slug") slug: string) { return this.inbox.schoolAppeals(slug, req.user); }
  @Post("schools/:slug/family-appeals/:id/review") async review(@Req() req: AuthenticatedRequest, @Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: ReviewBody) {
    const result = await this.inbox.review(slug, req.user, id, body.response);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }
}
