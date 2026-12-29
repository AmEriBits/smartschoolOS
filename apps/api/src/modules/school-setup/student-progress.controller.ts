import { Controller, Get, Param, ParseUUIDPipe, Query, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { StudentProgressService } from "./student-progress.service";

@Controller("schools/:schoolSlug/progress")
@UseGuards(SupabaseAuthGuard)
export class StudentProgressController {
  constructor(private readonly progress: StudentProgressService) {}

  @Get("admin")
  admin(@Param("schoolSlug") slug: string, @Query("classArmId", ParseUUIDPipe) classArmId: string, @Req() request: AuthenticatedRequest) {
    return this.progress.adminClass(slug, request.user, classArmId);
  }

  @Get("teacher")
  teacher(@Param("schoolSlug") slug: string, @Query("assignmentId", ParseUUIDPipe) assignmentId: string, @Req() request: AuthenticatedRequest) {
    return this.progress.teacherClass(slug, request.user, assignmentId);
  }

  @Get("student")
  student(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.progress.student(slug, request.user);
  }

  @Get("parent")
  parent(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.progress.parent(slug, request.user);
  }
}
