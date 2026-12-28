import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { PublishTimetableDto, SaveTimetableDto } from "./timetable.dto";
import { TimetableService } from "./timetable.service";

@Controller()
@UseGuards(SupabaseAuthGuard)
export class TimetableController {
  constructor(private readonly timetable: TimetableService) {}
  @Get("schools/:slug/timetable/admin")
  admin(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.timetable.admin(slug, req.user); }
  @Put("schools/:slug/timetable/:termId")
  save(@Param("slug") slug: string, @Param("termId", ParseUUIDPipe) term: string, @Req() req: AuthenticatedRequest, @Body() body: SaveTimetableDto) {
    return this.timetable.save(slug, term, req.user, body);
  }
  @Post("schools/:slug/timetable/:termId/publish")
  publish(@Param("slug") slug: string, @Param("termId", ParseUUIDPipe) term: string, @Req() req: AuthenticatedRequest, @Body() body: PublishTimetableDto) {
    return this.timetable.publish(slug, term, req.user, body.revision);
  }
  @Get("schools/:slug/timetable/teacher")
  teacher(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.timetable.teacherView(slug, req.user); }
  @Get("schools/:slug/timetable/student")
  student(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.timetable.studentView(slug, req.user); }
  @Get("parent/timetables")
  parent(@Req() req: AuthenticatedRequest) { return this.timetable.parentView(req.user); }
}
