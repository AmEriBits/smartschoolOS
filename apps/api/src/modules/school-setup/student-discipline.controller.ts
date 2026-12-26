import { Body, Controller, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { IsString, MaxLength, MinLength } from "class-validator";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { NotificationEmailService } from "../schools/notification-email.service";
import { StudentDisciplineService } from "./student-discipline.service";

class ReasonDto {
  @IsString() @MinLength(8) @MaxLength(500) reason!: string;
}
class SuspensionDto extends ReasonDto {
  @IsString() @MinLength(8) @MaxLength(500) notice!: string;
}

@Controller("schools/:slug/people/students/:id/discipline")
@UseGuards(SupabaseAuthGuard)
export class StudentDisciplineController {
  constructor(private readonly discipline: StudentDisciplineService, private readonly emails: NotificationEmailService) {}
  @Post("suspend")
  async suspend(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest, @Body() input: SuspensionDto) {
    const result = await this.discipline.suspend(slug, req.user, id, input.reason, input.notice);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }
  @Post("reinstate")
  async reinstate(@Param("slug") slug: string, @Param("id", new ParseUUIDPipe()) id: string, @Req() req: AuthenticatedRequest, @Body() input: ReasonDto) {
    const result = await this.discipline.reinstate(slug, req.user, id, input.reason);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }
}
