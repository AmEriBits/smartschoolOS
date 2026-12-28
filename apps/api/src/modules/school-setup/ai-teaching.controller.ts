import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { GenerateTeachingDto } from "./ai-teaching.dto";
import { AiTeachingService } from "./ai-teaching.service";

@Controller("schools/:slug/ai-teaching")
@UseGuards(SupabaseAuthGuard)
export class AiTeachingController {
  constructor(private readonly ai: AiTeachingService) {}
  @Get("usage")
  usage(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.ai.usage(slug, req.user); }
  @Post("generate")
  generate(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Body() input: GenerateTeachingDto) {
    return this.ai.generate(slug, req.user, input);
  }
}
