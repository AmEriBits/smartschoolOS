import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import {
  CreateOrganisationSchoolApplicationDto,
  CreateTeacherSchoolAccessGrantDto,
} from "./school-application.dto";
import { SchoolApplicationService } from "./school-application.service";

@Controller("organisations/:organisationSlug/schools")
@UseGuards(SupabaseAuthGuard)
export class OrganisationsController {
  constructor(private readonly applications: SchoolApplicationService) {}

  @Get()
  list(@Param("organisationSlug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.applications.listOrganisationSchools(slug, request.user);
  }

  @Post("applications")
  submitSchoolApplication(
    @Param("organisationSlug") slug: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateOrganisationSchoolApplicationDto,
  ) {
    return this.applications.submitOrganisationSchoolApplication(slug, request.user, input);
  }

  @Post(":schoolId/invite-admin")
  inviteAdministrator(
    @Param("organisationSlug") slug: string,
    @Param("schoolId", new ParseUUIDPipe()) schoolId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.applications.inviteOrganisationSchoolAdministrator(slug, schoolId, request.user);
  }

  @Post("teacher-access-grants")
  createTeacherAccessGrant(
    @Param("organisationSlug") slug: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateTeacherSchoolAccessGrantDto,
  ) {
    return this.applications.createTeacherSchoolAccessGrant(slug, request.user, input);
  }

  @Delete("teacher-access-grants/:grantId")
  revokeTeacherAccessGrant(
    @Param("organisationSlug") slug: string,
    @Param("grantId", new ParseUUIDPipe()) grantId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.applications.revokeTeacherSchoolAccessGrant(slug, request.user, grantId);
  }
}
