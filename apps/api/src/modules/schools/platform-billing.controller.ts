import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { PlatformOperatorGuard } from "../../auth/platform-operator.guard";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { PlatformBillingService } from "./platform-billing.service";

@Controller("platform/billing")
@UseGuards(SupabaseAuthGuard, PlatformOperatorGuard)
export class PlatformBillingController {
  constructor(private readonly billing: PlatformBillingService) {}

  @Get()
  overview() { return this.billing.overview(); }

  @Post("plans")
  createPlan(@Body() input: { name: string; code: string; description?: string; amountKobo: number; interval?: "MONTHLY" | "ANNUAL" }, @Req() request: AuthenticatedRequest) {
    return this.billing.createPlan(request.user, input);
  }

  @Patch("plans/:id")
  updatePlan(@Param("id", new ParseUUIDPipe()) id: string, @Body() input: { name?: string; description?: string; amountKobo?: number; interval?: "MONTHLY" | "ANNUAL"; isActive?: boolean }, @Req() request: AuthenticatedRequest) {
    return this.billing.updatePlan(request.user, id, input);
  }

  @Post("subscriptions")
  assignPlan(@Body() input: { schoolId: string; planId: string }, @Req() request: AuthenticatedRequest) {
    return this.billing.assignPlan(request.user, input.schoolId, input.planId);
  }

  @Post("invoices")
  createInvoice(@Body() input: { schoolId: string; description?: string; dueAt: string }, @Req() request: AuthenticatedRequest) {
    return this.billing.createInvoice(request.user, input);
  }

  @Post("invoices/:id/reconcile")
  reconcile(@Param("id", new ParseUUIDPipe()) id: string, @Body() input: { reference?: string }, @Req() request: AuthenticatedRequest) {
    return this.billing.reconcile(request.user, id, input.reference);
  }
}

@Controller("schools/:schoolSlug/platform-billing")
@UseGuards(SupabaseAuthGuard)
export class SchoolPlatformBillingController {
  constructor(private readonly billing: PlatformBillingService) {}

  @Get()
  get(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.billing.schoolBilling(slug, request.user);
  }

  @Post("invoices/:invoiceId/paystack/initialize")
  initialize(@Param("schoolSlug") slug: string, @Param("invoiceId", new ParseUUIDPipe()) invoiceId: string, @Req() request: AuthenticatedRequest) {
    return this.billing.initializeSchoolCheckout(slug, request.user, invoiceId);
  }

  @Post("paystack/verify")
  verify(@Param("schoolSlug") slug: string, @Body() input: { reference: string }, @Req() request: AuthenticatedRequest) {
    return this.billing.verifySchoolCheckout(slug, request.user, input.reference);
  }
}

@Controller("platform/billing/paystack")
export class PlatformBillingPaystackWebhookController {
  constructor(private readonly billing: PlatformBillingService) {}

  @Post("webhook")
  webhook(@Req() request: { rawBody?: Buffer; headers: Record<string, string | string[] | undefined> }) {
    if (!request.rawBody) throw new ForbiddenException("Raw Paystack webhook body is not available.");
    return this.billing.handlePaystackWebhook(request.rawBody, request.headers);
  }
}
