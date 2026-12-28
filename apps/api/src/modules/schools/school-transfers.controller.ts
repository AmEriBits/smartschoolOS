import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { AcceptSchoolTransferDto, CreateSchoolTransferDto, ReviewSchoolTransferDto } from "./school-transfers.dto";
import { SchoolTransfersService } from "./school-transfers.service";

@Controller()
@UseGuards(SupabaseAuthGuard)
export class SchoolTransfersController {
  constructor(private readonly transfers: SchoolTransfersService) {}

  @Get("organisations/:slug/lifecycle-report")
  report(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.transfers.lifecycleReport(slug, request.user);
  }

  @Get("organisations/:slug/transfers/options")
  options(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.transfers.options(slug, request.user);
  }

  @Get("organisations/:slug/transfers")
  list(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.transfers.list(slug, request.user);
  }

  @Post("organisations/:slug/transfers")
  create(@Param("slug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: CreateSchoolTransferDto) {
    return this.transfers.create(slug, request.user, input);
  }

  @Post("organisations/:slug/transfers/:id/cancel")
  cancel(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.transfers.cancel(slug, request.user, id);
  }

  @Get("schools/:slug/outgoing-transfers/options")
  schoolOptions(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.transfers.schoolOptions(slug, request.user);
  }

  @Post("schools/:slug/outgoing-transfers")
  createFromSchool(@Param("slug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: CreateSchoolTransferDto) {
    return this.transfers.createFromSchool(slug, request.user, input);
  }

  @Post("schools/:slug/outgoing-transfers/:id/cancel")
  cancelFromSchool(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.transfers.cancelFromSchool(slug, request.user, id);
  }

  @Post("schools/:slug/outgoing-transfers/:id/notify-guardians")
  notifyGuardians(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.transfers.notifyGuardians(slug, request.user, id);
  }

  @Get("schools/:slug/transfer-history")
  history(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.transfers.schoolHistory(slug, request.user);
  }

  @Get("schools/:slug/incoming-transfers")
  incoming(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.transfers.incoming(slug, request.user);
  }

  @Post("schools/:slug/incoming-transfers/:id/accept")
  accept(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest, @Body() input: AcceptSchoolTransferDto) {
    return this.transfers.review(slug, request.user, id, true, input.note, input.agreementAccepted, input.targetClassArmId);
  }

  @Post("schools/:slug/incoming-transfers/:id/reject")
  reject(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest, @Body() input: ReviewSchoolTransferDto) {
    return this.transfers.review(slug, request.user, id, false, input.note);
  }
}
