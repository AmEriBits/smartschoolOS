import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { CoverageDto, CreateCurriculumDto, CurriculumRevisionDto, UpdateCurriculumDto } from "./curriculum.dto";
import { CurriculumService } from "./curriculum.service";

@Controller()
@UseGuards(SupabaseAuthGuard)
export class CurriculumController {
  constructor(private readonly curriculum: CurriculumService) {}
  @Get("schools/:slug/curriculum/admin")
  admin(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.curriculum.admin(slug, req.user); }
  @Post("schools/:slug/curriculum")
  create(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Body() input: CreateCurriculumDto) {
    return this.curriculum.create(slug, req.user, input);
  }
  @Put("schools/:slug/curriculum/:id")
  update(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Body() input: UpdateCurriculumDto) {
    return this.curriculum.update(slug, id, req.user, input);
  }
  @Post("schools/:slug/curriculum/:id/publish")
  publish(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Body() input: CurriculumRevisionDto) {
    return this.curriculum.publish(slug, id, req.user, input.revision);
  }
  @Get("schools/:slug/curriculum/teacher")
  teacher(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.curriculum.teacher(slug, req.user); }
  @Put("schools/:slug/curriculum/teacher/:assignmentId/topics/:topicId")
  coverage(@Param("slug") slug: string, @Param("assignmentId", ParseUUIDPipe) assignment: string,
    @Param("topicId", ParseUUIDPipe) topic: string, @Req() req: AuthenticatedRequest, @Body() input: CoverageDto) {
    return this.curriculum.coverage(slug, assignment, topic, req.user, input);
  }
  @Get("schools/:slug/curriculum/student")
  student(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.curriculum.student(slug, req.user); }
  @Get("parent/curriculum")
  parent(@Req() req: AuthenticatedRequest) { return this.curriculum.parent(req.user); }
}
