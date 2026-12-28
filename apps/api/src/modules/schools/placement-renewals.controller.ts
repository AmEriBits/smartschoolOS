import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { IsUUID } from "class-validator";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { PlacementRenewalsService } from "./placement-renewals.service";

class ScheduleRenewalDto {
  @IsUUID() sourcePlacementId!: string;
  @IsUUID() targetOfferingId!: string;
}

@Controller("schools/:slug/placement-renewals")
@UseGuards(SupabaseAuthGuard)
export class PlacementRenewalsController {
  constructor(private readonly renewals: PlacementRenewalsService) {}
  @Get() options(@Param("slug") slug: string, @Req() req: AuthenticatedRequest) { return this.renewals.options(slug, req.user); }
  @Post() create(@Param("slug") slug: string, @Req() req: AuthenticatedRequest, @Body() body: ScheduleRenewalDto) {
    return this.renewals.create(slug, req.user, body.sourcePlacementId, body.targetOfferingId);
  }
  @Post(":id/cancel") cancel(@Param("slug") slug: string, @Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.renewals.cancel(slug, req.user, id);
  }
}
