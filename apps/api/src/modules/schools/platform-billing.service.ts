import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { PlatformBillingInterval, PlatformInvoicePaymentStatus, PlatformInvoiceStatus, PlatformOperatorRole, Prisma } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "./authorize-school-admin";

@Injectable()
export class PlatformBillingService {
  constructor(private readonly prisma: PrismaService) {}

  private async requireSuperAdmin(user: AuthenticatedUser) {
    const operator = await this.prisma.platformOperator.findUnique({ where: { authUserId: user.id }, select: { role: true, status: true } });
    if (!operator || operator.status !== "ACTIVE" || operator.role !== PlatformOperatorRole.SUPER_ADMIN) throw new ForbiddenException("Platform billing is restricted to active super-admins.");
  }

  async overview() {
    const [plans, schools, subscriptions, invoices] = await Promise.all([
      this.prisma.platformBillingPlan.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
      this.prisma.school.findMany({ select: { id: true, name: true, slug: true, organisation: { select: { name: true } }, platformSubscription: { include: { plan: true } } }, orderBy: { name: "asc" } }),
      this.prisma.schoolPlatformSubscription.count({ where: { status: "ACTIVE" } }),
      this.prisma.platformInvoice.findMany({ include: { school: { select: { id: true, name: true, slug: true } } }, orderBy: { createdAt: "desc" }, take: 100 }),
    ]);
    return { plans, schools, subscriptions, invoices };
  }

  async createPlan(user: AuthenticatedUser, input: { name: string; code: string; description?: string; amountKobo: number; interval?: "MONTHLY" | "ANNUAL" }) {
    await this.requireSuperAdmin(user);
    if (!input.name?.trim() || !/^[a-z0-9-]+$/.test(input.code ?? "") || !Number.isInteger(input.amountKobo) || input.amountKobo < 0) throw new BadRequestException("Enter a plan name, a lowercase code, and a valid amount in kobo.");
    return this.prisma.platformBillingPlan.create({ data: { name: input.name.trim(), code: input.code, description: input.description?.trim() || null, amountKobo: input.amountKobo, interval: input.interval ?? PlatformBillingInterval.MONTHLY } });
  }

  async updatePlan(user: AuthenticatedUser, id: string, input: { name?: string; description?: string; amountKobo?: number; interval?: "MONTHLY" | "ANNUAL"; isActive?: boolean }) {
    await this.requireSuperAdmin(user);
    if (input.amountKobo !== undefined && (!Number.isInteger(input.amountKobo) || input.amountKobo < 0)) throw new BadRequestException("Amount must be a non-negative integer in kobo.");
    return this.prisma.platformBillingPlan.update({ where: { id }, data: { ...input, name: input.name?.trim(), description: input.description?.trim() || null } });
  }

  async assignPlan(user: AuthenticatedUser, schoolId: string, planId: string) {
    await this.requireSuperAdmin(user);
    const [school, plan] = await Promise.all([this.prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } }), this.prisma.platformBillingPlan.findFirst({ where: { id: planId, isActive: true }, select: { id: true } })]);
    if (!school || !plan) throw new NotFoundException("Choose an existing school and active plan.");
    const existing = await this.prisma.schoolPlatformSubscription.findUnique({ where: { schoolId } });
    if (existing) return this.prisma.schoolPlatformSubscription.update({ where: { schoolId }, data: { planId, status: "ACTIVE" }, include: { plan: true } });
    return this.prisma.schoolPlatformSubscription.create({ data: { schoolId, planId, status: "ACTIVE" }, include: { plan: true } });
  }

  async createInvoice(user: AuthenticatedUser, input: { schoolId: string; description?: string; dueAt: string }) {
    await this.requireSuperAdmin(user);
    const subscription = await this.prisma.schoolPlatformSubscription.findUnique({ where: { schoolId: input.schoolId }, include: { plan: true } });
    const dueAt = new Date(input.dueAt);
    if (!subscription || Number.isNaN(dueAt.getTime())) throw new BadRequestException("Choose a subscribed school and a valid due date.");
    const reference = `SSPLAT-${randomUUID()}`;
    return this.prisma.platformInvoice.create({ data: { schoolId: input.schoolId, subscriptionId: subscription.id, reference, description: input.description?.trim() || `${subscription.plan.name} subscription`, amountKobo: subscription.plan.amountKobo, dueAt, periodStart: new Date(), periodEnd: null } });
  }

  async reconcile(user: AuthenticatedUser, invoiceId: string, suppliedReference?: string) {
    await this.requireSuperAdmin(user);
    const invoice = await this.prisma.platformInvoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException("Invoice not found.");
    if (invoice.status === PlatformInvoiceStatus.PAID) throw new ConflictException("This invoice is already paid.");
    const reference = suppliedReference?.trim() || `MANUAL-${invoice.reference}`;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.platformInvoice.update({ where: { id: invoiceId }, data: { status: PlatformInvoiceStatus.PAID } });
      await tx.platformInvoicePayment.create({ data: { invoiceId, reference, amountKobo: invoice.amountKobo, method: "MANUAL", status: PlatformInvoicePaymentStatus.CONFIRMED, recordedByAuthId: user.id } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "platform.billing.invoice.reconciled", entityType: "PLATFORM_INVOICE", entityId: invoiceId, details: { reference, amountKobo: invoice.amountKobo } as Prisma.InputJsonValue } });
      return updated;
    });
  }

  async schoolBilling(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const [subscription, invoices] = await Promise.all([
      this.prisma.schoolPlatformSubscription.findUnique({ where: { schoolId: school.id }, include: { plan: true } }),
      this.prisma.platformInvoice.findMany({ where: { schoolId: school.id }, include: { payments: { orderBy: { paidAt: "desc" } } }, orderBy: { createdAt: "desc" } }),
    ]);
    return { school: { id: school.id, name: school.name, slug: school.slug }, subscription, invoices };
  }

  async initializeSchoolCheckout(slug: string, user: AuthenticatedUser, invoiceId: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    if (!user.emailConfirmedAt || !user.email) throw new ForbiddenException("A verified school administrator email is required to start checkout.");
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) throw new NotFoundException("Online checkout is not configured for this environment yet.");
    const invoice = await this.prisma.platformInvoice.findFirst({ where: { id: invoiceId, schoolId: school.id }, select: { id: true, reference: true, amountKobo: true, status: true } });
    if (!invoice) throw new NotFoundException("Platform invoice not found.");
    if (invoice.status === PlatformInvoiceStatus.PAID) throw new ConflictException("This invoice is already paid.");
    const existing = await this.prisma.platformInvoicePayment.findFirst({ where: { invoiceId, method: "PAYSTACK", status: PlatformInvoicePaymentStatus.PENDING } });
    if (existing) throw new ConflictException("A checkout for this invoice is already pending.");
    const origin = (process.env.SCHOOL_PORTAL_ORIGIN?.trim() || process.env.WEB_ORIGIN?.split(",")[0]?.trim())?.replace(/\/+$/, "");
    if (!origin) throw new NotFoundException("SCHOOL_PORTAL_ORIGIN or WEB_ORIGIN is not configured for the API.");
    const reference = `SSB-${randomUUID()}`;
    const payment = await this.prisma.platformInvoicePayment.create({ data: { invoiceId, reference, amountKobo: invoice.amountKobo, method: "PAYSTACK", status: PlatformInvoicePaymentStatus.PENDING, recordedByAuthId: user.id } });
    try {
      const response = await fetch("https://api.paystack.co/transaction/initialize", { method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" }, body: JSON.stringify({ email: user.email, amount: invoice.amountKobo, currency: "NGN", reference, callback_url: `${origin}/s/${encodeURIComponent(slug)}/workspace/school-admin/platform-billing?reference=${encodeURIComponent(reference)}`, metadata: { platformInvoiceId: invoice.id, schoolId: school.id } }) });
      const result = await response.json() as { status?: boolean; message?: string; data?: { authorization_url?: string } };
      if (!response.ok || !result.status || !result.data?.authorization_url) throw new Error(result.message || "Paystack checkout could not be initialized.");
      return { reference, authorizationUrl: result.data.authorization_url, amountKobo: invoice.amountKobo };
    } catch (error) {
      await this.prisma.platformInvoicePayment.update({ where: { id: payment.id }, data: { status: PlatformInvoicePaymentStatus.REJECTED } });
      throw new BadRequestException(error instanceof Error ? error.message : "Paystack checkout could not be initialized.");
    }
  }

  async verifySchoolCheckout(slug: string, user: AuthenticatedUser, reference: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const payment = await this.prisma.platformInvoicePayment.findFirst({ where: { reference, method: "PAYSTACK", invoice: { schoolId: school.id } }, include: { invoice: true } });
    if (!payment) throw new NotFoundException("Platform payment not found for this school.");
    if (payment.status === PlatformInvoicePaymentStatus.CONFIRMED) return { reference, status: payment.status };
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) throw new NotFoundException("Online checkout is not configured for this environment yet.");
    const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${secret}` } });
    const result = await response.json() as { status?: boolean; message?: string; data?: { reference?: string; amount?: number; currency?: string; status?: string } };
    if (!response.ok || !result.status || !result.data) throw new BadRequestException(result.message || "Paystack could not verify this transaction yet.");
    const v = result.data;
    if (v.reference !== reference || v.amount !== payment.amountKobo || v.currency !== "NGN") throw new ConflictException("Paystack verification did not match the invoice amount and currency.");
    if (v.status === "success") await this.confirmPayment(payment.id);
    else if (v.status === "failed") await this.prisma.platformInvoicePayment.updateMany({ where: { id: payment.id, status: PlatformInvoicePaymentStatus.PENDING }, data: { status: PlatformInvoicePaymentStatus.REJECTED } });
    return { reference, status: (await this.prisma.platformInvoicePayment.findUniqueOrThrow({ where: { id: payment.id }, select: { status: true } })).status };
  }

  async handlePaystackWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>) {
    const signature = headers["x-paystack-signature"];
    const secret = process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY;
    if (typeof signature !== "string" || !secret) throw new ForbiddenException("Invalid Paystack webhook signature.");
    const expected = createHmac("sha512", secret).update(rawBody).digest();
    const actual = Buffer.from(signature, "hex");
    if (actual.length !== expected.length || !timingSafeEqual(expected, actual)) throw new ForbiddenException("Invalid Paystack webhook signature.");
    const event = JSON.parse(rawBody.toString("utf8")) as { event?: string; data?: { reference?: string; status?: string; amount?: number; currency?: string } };
    if (event.event !== "charge.success" || !event.data?.reference || event.data.status !== "success") return { received: true };
    const payment = await this.prisma.platformInvoicePayment.findUnique({ where: { reference: event.data.reference } });
    if (!payment || payment.method !== "PAYSTACK" || payment.amountKobo !== event.data.amount || event.data.currency !== "NGN") return { received: true };
    await this.confirmPayment(payment.id);
    return { received: true };
  }

  private async confirmPayment(paymentId: string) {
    await this.prisma.$transaction(async tx => {
      const payment = await tx.platformInvoicePayment.findUnique({ where: { id: paymentId }, select: { invoiceId: true, status: true } });
      if (!payment || payment.status !== PlatformInvoicePaymentStatus.PENDING) return;
      await tx.platformInvoicePayment.update({ where: { id: paymentId }, data: { status: PlatformInvoicePaymentStatus.CONFIRMED } });
      await tx.platformInvoice.update({ where: { id: payment.invoiceId }, data: { status: PlatformInvoiceStatus.PAID } });
      await tx.auditEvent.create({ data: { action: "platform.billing.invoice.paystack_confirmed", entityType: "PLATFORM_INVOICE", entityId: payment.invoiceId, details: { paymentId } } });
    });
  }
}
