import { Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import { CreateFeeChargeDto, InitializePaystackCheckoutDto, RecordFeePaymentDto, ReconcileFeePaymentDto, VerifyPaystackCheckoutDto } from "./fees.dto";
import { FeesService } from "./fees.service";

@Controller("schools/:schoolSlug/fees")
@UseGuards(SupabaseAuthGuard)
export class FeesController {
  constructor(private readonly fees: FeesService) {}

  @Get("admin")
  admin(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.fees.admin(slug, request.user);
  }

  @Post("charges")
  createCharge(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: CreateFeeChargeDto) {
    return this.fees.createCharge(slug, request.user, input);
  }

  @Post("payments")
  recordPayment(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: RecordFeePaymentDto) {
    return this.fees.recordPayment(slug, request.user, input);
  }

  @Patch("payments/:paymentId/reconcile")
  reconcile(@Param("schoolSlug") slug: string, @Param("paymentId", ParseUUIDPipe) paymentId: string, @Req() request: AuthenticatedRequest, @Body() input: ReconcileFeePaymentDto) {
    return this.fees.reconcile(slug, request.user, paymentId, input.status, input.note);
  }

  @Get("family")
  family(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.fees.family(slug, request.user);
  }

  @Post("paystack/initialize")
  initializePaystack(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: InitializePaystackCheckoutDto) {
    return this.fees.initializePaystack(slug, request.user, input.feeChargeId, input.studentId);
  }

  @Post("paystack/verify")
  verifyPaystack(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest, @Body() input: VerifyPaystackCheckoutDto) {
    return this.fees.verifyPaystack(slug, request.user, input.reference);
  }
}

@Controller("fees/paystack")
export class PaystackWebhookController {
  constructor(private readonly fees: FeesService) {}

  @Post("webhook")
  webhook(@Req() request: { rawBody?: Buffer; headers: Record<string, string | string[] | undefined> }) {
    if (!request.rawBody) throw new ForbiddenException("Raw Paystack webhook body is not available.");
    return this.fees.handlePaystackWebhook(request.rawBody, request.headers);
  }
}
