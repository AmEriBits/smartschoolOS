import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { NotificationEmailService } from "../schools/notification-email.service";
import { CreateDisciplineCaseDto, DisciplineAppealDto, DisciplineReviewDto } from "./discipline-cases.dto";
import { DisciplineCasesService } from "./discipline-cases.service";

@Controller()
@UseGuards(SupabaseAuthGuard)
export class DisciplineCasesController {
  constructor(private readonly cases: DisciplineCasesService, private readonly emails: NotificationEmailService) {}
  @Get("schools/:slug/discipline/cases")
  list(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.cases.list(slug, req.user); }
  @Post("schools/:slug/discipline/cases")
  async create(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Body() input: CreateDisciplineCaseDto) {
    const result = await this.cases.create(slug, req.user, input);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }
  @Post("schools/:slug/discipline/cases/:id/review")
  async review(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest, @Body() input: DisciplineReviewDto) {
    const result = await this.cases.review(slug, req.user, id, input);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }
  @Post("parent/discipline/:id/appeals")
  appeal(@Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest, @Body() input: DisciplineAppealDto) {
    return this.cases.appeal(id, req.user, input.statement);
  }
}
