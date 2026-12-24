import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { SuperAdminGuard } from "../../auth/super-admin.guard";
import {
  InvitePlatformOperatorDto,
  UpdatePlatformOperatorRoleDto,
} from "./platform-operator.dto";
import { PlatformOperatorService } from "./platform-operator.service";

@Controller("platform/operators")
@UseGuards(SupabaseAuthGuard)
export class PlatformOperatorsController {
  constructor(private readonly operators: PlatformOperatorService) {}

  @Get("me")
  getCurrent(@Req() request: AuthenticatedRequest) {
    return this.operators.getCurrentOperator(request.user);
  }

  @Post("accept")
  accept(@Req() request: AuthenticatedRequest) {
    return this.operators.acceptInvitation(request.user);
  }

  @Get()
  @UseGuards(SuperAdminGuard)
  list() {
    return this.operators.listOperators();
  }

  @Post("invitations")
  @UseGuards(SuperAdminGuard)
  invite(
    @Body() input: InvitePlatformOperatorDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.operators.invite(request.user, input.email, input.role);
  }

  @Patch(":id/role")
  @UseGuards(SuperAdminGuard)
  updateRole(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() input: UpdatePlatformOperatorRoleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.operators.updateRole(request.user, id, input.role);
  }

  @Post(":id/revoke")
  @UseGuards(SuperAdminGuard)
  revoke(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.operators.revoke(request.user, id);
  }
}
