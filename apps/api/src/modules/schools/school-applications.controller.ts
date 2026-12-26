import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { CreateSchoolApplicationDto, SaveSchoolApplicationDraftDto } from "./school-application.dto";
import { SchoolApplicationService } from "./school-application.service";

@Controller("school-applications")
@UseGuards(SupabaseAuthGuard)
export class SchoolApplicationsController {
  constructor(private readonly applications: SchoolApplicationService) {}

  @Post()
  submit(@Req() request: AuthenticatedRequest, @Body() input: CreateSchoolApplicationDto) {
    return this.applications.submitApplication(request.user, input);
  }

  @Put("draft")
  saveDraft(@Req() request: AuthenticatedRequest, @Body() input: SaveSchoolApplicationDraftDto) {
    return this.applications.saveDraft(request.user, input);
  }

  @Post(":id/submit-draft")
  submitDraft(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateSchoolApplicationDto,
  ) {
    return this.applications.submitDraftApplication(request.user, id, input);
  }

  @Post(":id/revise")
  revise(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.applications.reviseApplication(request.user, id);
  }

  @Get("mine")
  getLatest(@Req() request: AuthenticatedRequest) {
    return this.applications.getLatestApplication(request.user);
  }

  @Get(":id")
  getMine(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.applications.getApplication(request.user.id, id);
  }
}
