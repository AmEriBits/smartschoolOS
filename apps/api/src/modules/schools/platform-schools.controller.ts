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
import { PlatformOperatorGuard } from "../../auth/platform-operator.guard";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import {
  ActivateSchoolDto,
  RejectSchoolApplicationDto,
  SchoolLifecycleReasonDto,
  UpdatePlatformSchoolIdentityDto,
} from "./school-application.dto";
import { SchoolApplicationService } from "./school-application.service";

@Controller("platform")
@UseGuards(SupabaseAuthGuard, PlatformOperatorGuard)
export class PlatformSchoolsController {
  constructor(private readonly applications: SchoolApplicationService) {}

  @Get("school-applications")
  listApplications() {
    return this.applications.listPendingApplications();
  }

  @Get("school-applications/rejected")
  listRejectedApplications() {
    return this.applications.listRejectedApplications();
  }

  @Get("school-applications/:id")
  getApplication(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.applications.getPlatformApplication(id);
  }

  @Post("school-applications/:id/approve")
  approve(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.applications.approveApplication(id, request.user);
  }

  @Post("school-applications/:id/reject")
  reject(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() input: RejectSchoolApplicationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.applications.rejectApplication(id, input.reason, request.user);
  }

  @Get("schools")
  listSchools() {
    return this.applications.listPlatformSchools();
  }

  @Get("organisations")
  listOrganisations() {
    return this.applications.listPlatformOrganisations();
  }

  @Get("schools/:id")
  getSchool(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.applications.getPlatformSchoolDetail(id);
  }

  @Put("schools/:id/identity")
  updateSchoolIdentity(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() input: UpdatePlatformSchoolIdentityDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.applications.updatePlatformSchoolIdentity(id, request.user, input);
  }

  @Post("schools/:id/invite-admin")
  inviteAdmin(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.applications.inviteAdministratorAgain(id, request.user);
  }

  @Post("schools/:id/activate")
  activate(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() input: ActivateSchoolDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.applications.activateSchool(id, request.user, input.discoverable);
  }

  @Post("schools/:id/suspend")
  suspend(@Param("id", new ParseUUIDPipe()) id: string, @Body() input: SchoolLifecycleReasonDto, @Req() request: AuthenticatedRequest) {
    return this.applications.suspendSchool(id, request.user, input.reason);
  }

  @Post("schools/:id/reactivate")
  reactivate(@Param("id", new ParseUUIDPipe()) id: string, @Body() input: SchoolLifecycleReasonDto, @Req() request: AuthenticatedRequest) {
    return this.applications.reactivateSchool(id, request.user, input.reason);
  }
}
