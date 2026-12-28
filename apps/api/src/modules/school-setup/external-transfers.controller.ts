import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { ExternalTransfersService } from "./external-transfers.service";
import { AcceptExternalTransferDto, ExternalTransferPolicyDto, CancelExternalTransferDto, CompleteExternalTransferDto, RequestExternalTransferDto } from "./external-transfers.dto";
import { NotificationEmailService } from "../schools/notification-email.service";

@Controller("schools/:slug")
@UseGuards(SupabaseAuthGuard)
export class ExternalTransfersController {
  constructor(private readonly transfers: ExternalTransfersService, private readonly emails: NotificationEmailService) {}
  @Get("external-transfers/policy")
  policy(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.transfers.getPolicy(slug, req.user); }
  @Post("external-transfers/policy")
  updatePolicy(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Body() input: ExternalTransferPolicyDto) {
    return this.transfers.setPolicy(slug, req.user, input.requireExternalTransferAcknowledgement);
  }
  @Get("external-transfers/options")
  options(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Query("search") search = "") {
    return this.transfers.options(slug, req.user, search);
  }
  @Get("external-transfers/incoming")
  incoming(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.transfers.incoming(slug, req.user); }
  @Post("external-transfers/:id/accept")
  accept(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Body() input: AcceptExternalTransferDto) {
    return this.transfers.accept(slug, req.user, id, input.classArmId, input.decisionNote);
  }
  @Post("external-transfers/:id/reject")
  reject(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Body() input: CancelExternalTransferDto) {
    return this.transfers.reject(slug, req.user, id, input.decisionNote);
  }
  @Get("external-transfers")
  list(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.transfers.list(slug, req.user); }
  @Post("external-transfers")
  async request(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Body() input: RequestExternalTransferDto) {
    const result = await this.transfers.request(slug, req.user, input);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }
  @Post("external-transfers/:id/complete")
  async complete(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Body() input: CompleteExternalTransferDto) {
    const result = await this.transfers.complete(slug, req.user, id, input.decisionNote);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }
  @Post("external-transfers/:id/cancel")
  cancel(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Body() input: CancelExternalTransferDto) {
    return this.transfers.cancel(slug, req.user, id, input.decisionNote);
  }
  @Get("external-transfers/:id/report")
  saved(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.transfers.savedReport(slug, req.user, id);
  }
  @Get("students/:id/academic-record")
  report(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.transfers.report(slug, req.user, id);
  }
}
