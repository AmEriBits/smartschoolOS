import { Body, Controller, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { AcceptInvitationDto } from "./school-application.dto";
import { SchoolApplicationService } from "./school-application.service";

@Controller("invitations")
@UseGuards(SupabaseAuthGuard)
export class InvitationsController {
  constructor(private readonly applications: SchoolApplicationService) {}

  @Post("accept")
  accept(@Body() input: AcceptInvitationDto, @Req() request: AuthenticatedRequest) {
    return this.applications.acceptInvitation(input.schoolSlug, input.role, request.user);
  }
}
