import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { AssessmentsService } from "./assessments.service";
import { CreateAssessmentDto, MarkAssessmentResultDto, ReplaceGradingScaleDto, SubmitAssessmentDto } from "./assessments.dto";

@Controller()
@UseGuards(SupabaseAuthGuard)
export class AssessmentsController {
  constructor(private readonly assessments: AssessmentsService) {}

  @Get("schools/:slug/assessments/teacher")
  teacherList(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) { return this.assessments.teacherList(slug, request.user); }

  @Post("schools/:slug/assessments")
  create(@Param("slug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: CreateAssessmentDto) { return this.assessments.create(slug, request.user, input); }

  @Post("schools/:slug/assessments/:id/publish")
  publish(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.assessments.publish(slug, request.user, id); }

  @Put("schools/:slug/assessments/:id/results/:studentId")
  mark(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Param("studentId", ParseUUIDPipe) studentId: string, @Req() request: AuthenticatedRequest, @Body() input: MarkAssessmentResultDto) { return this.assessments.mark(slug, request.user, id, studentId, input); }

  @Get("schools/:slug/assessments/student")
  studentList(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) { return this.assessments.studentList(slug, request.user); }

  @Post("schools/:slug/assessments/:id/submit")
  submit(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest, @Body() input: SubmitAssessmentDto) { return this.assessments.submit(slug, request.user, id, input); }

  @Get("parent/assessments")
  parentList(@Req() request: AuthenticatedRequest) { return this.assessments.parentList(request.user); }

  @Get("schools/:slug/assessments/admin")
  adminList(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) { return this.assessments.adminList(slug, request.user); }

  @Put("schools/:slug/assessments/grading-scale")
  gradingScale(@Param("slug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: ReplaceGradingScaleDto) { return this.assessments.replaceGradingScale(slug, request.user, input); }
}
