import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { TeacherPlacementKind } from "@prisma/client";
import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { TeacherPlacementsService } from "./teacher-placements.service";

class PlacementDto {
  @IsUUID() teacherId!: string;
  @IsUUID() offeringId!: string;
  @IsDateString() startsAt!: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsEnum(TeacherPlacementKind) kind?: TeacherPlacementKind;
  @IsString() @MinLength(8) @MaxLength(500) reason!: string;
}
class ReviewDto {
  @IsString() @MinLength(3) @MaxLength(500) note!: string;
}
@Controller()
@UseGuards(SupabaseAuthGuard)
export class TeacherPlacementsController {
  constructor(private readonly placements: TeacherPlacementsService) {}
  @Get("organisations/:slug/teacher-placements") list(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.placements.options(slug, req.user); }
  @Post("organisations/:slug/teacher-placements") create(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Body() input: PlacementDto) { return this.placements.create(slug, req.user, input); }
  @Post("organisations/:slug/teacher-placements/:id/cancel") cancel(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest) { return this.placements.cancel(slug, req.user, id); }
  @Get("schools/:slug/teacher-placement-history") history(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.placements.history(slug, req.user); }
  @Get("schools/:slug/incoming-teacher-placements") incoming(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.placements.incoming(slug, req.user); }
  @Post("schools/:slug/incoming-teacher-placements/:id/approve") approve(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest, @Body() input: ReviewDto) { return this.placements.review(slug, req.user, id, true, input.note); }
  @Post("schools/:slug/incoming-teacher-placements/:id/reject") reject(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest, @Body() input: ReviewDto) { return this.placements.review(slug, req.user, id, false, input.note); }
}
