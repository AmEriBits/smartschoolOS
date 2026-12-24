import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { CreateOrganisationSchoolDto } from "./school-application.dto";
import { SchoolApplicationService } from "./school-application.service";

@Controller("organisations/:organisationSlug/schools")
@UseGuards(SupabaseAuthGuard)
export class OrganisationsController {
  constructor(private readonly applications: SchoolApplicationService) {}

  @Get()
  list(@Param("organisationSlug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.applications.listOrganisationSchools(slug, request.user);
  }

  @Post()
  create(
    @Param("organisationSlug") slug: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateOrganisationSchoolDto,
  ) {
    return this.applications.createOrganisationSchool(slug, request.user, input);
  }

  @Post(":schoolId/invite-admin")
  inviteAdministrator(
    @Param("organisationSlug") slug: string,
    @Param("schoolId", new ParseUUIDPipe()) schoolId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.applications.inviteOrganisationSchoolAdministrator(slug, schoolId, request.user);
  }
}
