import { Body, Controller, Get, Param, ParseEnumPipe, ParseIntPipe, ParseUUIDPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AttendanceKind } from "@prisma/client";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { NotificationEmailService } from "../schools/notification-email.service";
import { AttendanceService } from "./attendance.service";
import { CorrectAttendanceDto, SubmitAttendanceDto } from "./attendance.dto";

@Controller()
@UseGuards(SupabaseAuthGuard)
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService, private readonly emails: NotificationEmailService) {}

  @Get("schools/:slug/teacher/assignments/:id/attendance")
  sheet(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest,
    @Query("date") date: string, @Query("kind", new ParseEnumPipe(AttendanceKind)) kind: AttendanceKind,
    @Query("period", ParseIntPipe) period: number, @Query("entryId") entryId?: string) {
    return this.attendance.teacherSheet(slug, id, req.user, date, kind, period, entryId);
  }

  @Post("schools/:slug/teacher/assignments/:id/attendance")
  async submit(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest,
    @Body() input: SubmitAttendanceDto) {
    const result = await this.attendance.submit(slug, id, req.user, input);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }

  @Get("schools/:slug/attendance")
  list(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Query("date") date: string) {
    return this.attendance.adminList(slug, req.user, date);
  }

  @Get("schools/:slug/attendance/summary")
  summary(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Query("date") date: string) {
    return this.attendance.adminSummary(slug, req.user, date);
  }

  @Get("schools/:slug/attendance/:id/history")
  history(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.attendance.history(slug, req.user, id);
  }

  @Post("schools/:slug/attendance/marks/:id/correct")
  async correct(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest,
    @Body() input: CorrectAttendanceDto) {
    const result = await this.attendance.correct(slug, req.user, id, input);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }

  @Get("parent/attendance")
  family(@Req() req: AuthenticatedRequest) { return this.attendance.family(req.user); }
}
