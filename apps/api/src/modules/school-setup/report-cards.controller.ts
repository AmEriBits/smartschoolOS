import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { GenerateReportCardsDto, ReportCardCommentDto } from "./report-cards.dto";
import { ReportCardsService } from "./report-cards.service";

@Controller()
@UseGuards(SupabaseAuthGuard)
export class ReportCardsController {
  constructor(private readonly reports: ReportCardsService) {}

  @Get("schools/:slug/report-cards/admin")
  adminList(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) { return this.reports.adminList(slug, request.user); }

  @Post("schools/:slug/report-cards/generate")
  generate(@Param("slug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: GenerateReportCardsDto) { return this.reports.generate(slug, request.user, input); }

  @Post("schools/:slug/report-cards/publish")
  publish(@Param("slug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: GenerateReportCardsDto) { return this.reports.publish(slug, request.user, input); }

  @Get("schools/:slug/report-cards/teacher")
  teacherList(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) { return this.reports.teacherList(slug, request.user); }

  @Put("schools/:slug/report-cards/:id/subjects/:offeringId/comment")
  comment(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Param("offeringId", ParseUUIDPipe) offeringId: string, @Req() request: AuthenticatedRequest, @Body() input: ReportCardCommentDto) { return this.reports.comment(slug, request.user, id, offeringId, input); }

  @Get("schools/:slug/report-cards/student")
  studentList(@Param("slug") slug: string, @Req() request: AuthenticatedRequest) { return this.reports.studentList(slug, request.user); }

  @Get("parent/report-cards")
  parentList(@Req() request: AuthenticatedRequest) { return this.reports.parentList(request.user); }
}
