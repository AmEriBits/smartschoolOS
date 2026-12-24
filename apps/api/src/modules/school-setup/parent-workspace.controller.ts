import { Controller, Get, Param, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { ParentWorkspaceService } from "./parent-workspace.service";

@Controller("schools/:schoolSlug/parent")
@UseGuards(SupabaseAuthGuard)
export class ParentWorkspaceController {
  constructor(private readonly parentWorkspace: ParentWorkspaceService) {}

  @Get("workspace")
  getWorkspace(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.parentWorkspace.getWorkspace(slug, request.user);
  }
}

@Controller("parent")
@UseGuards(SupabaseAuthGuard)
export class ParentFamilyWorkspaceController {
  constructor(private readonly parentWorkspace: ParentWorkspaceService) {}

  @Get("workspace")
  getFamilyWorkspace(@Req() request: AuthenticatedRequest) {
    return this.parentWorkspace.getFamilyWorkspace(request.user);
  }
}
