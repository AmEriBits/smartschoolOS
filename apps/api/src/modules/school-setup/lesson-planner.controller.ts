import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { LessonDraftDto, ResourceUploadDto, UpdateLessonDto } from "./lesson-planner.dto";
import { LessonPlannerService } from "./lesson-planner.service";

@Controller("schools/:slug/lesson-planner")
@UseGuards(SupabaseAuthGuard)
export class LessonPlannerController {
  constructor(private readonly planner: LessonPlannerService) {}
  @Get("teacher")
  teacher(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.planner.workspace(slug, req.user); }
  @Post("lessons")
  create(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Body() input: LessonDraftDto) {
    return this.planner.create(slug, req.user, input);
  }
  @Put("lessons/:id")
  update(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Body() input: UpdateLessonDto) {
    return this.planner.update(slug, id, req.user, input);
  }
  @Post("resources/prepare")
  prepare(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Body() input: ResourceUploadDto) {
    return this.planner.prepareUpload(slug, req.user, input);
  }
  @Post("resources/:id/finish")
  finish(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.planner.finishUpload(slug, id, req.user);
  }
  @Post("resources/:id/teacher-download")
  teacherDownload(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.planner.teacherDownload(slug, id, req.user);
  }
  @Get("student")
  student(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.planner.studentWorkspace(slug, req.user); }
  @Post("resources/:id/student-download")
  studentDownload(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.planner.studentDownload(slug, id, req.user);
  }
}
