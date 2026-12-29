import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { FeePaymentStatus, SchoolMembershipRole, SchoolMembershipStatus, SchoolStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import type { CreateFeeChargeDto, RecordFeePaymentDto } from "./fees.dto";

@Injectable()
export class FeesService {
  constructor(private readonly prisma: PrismaService) {}

  async admin(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const [charges, payments, students] = await Promise.all([
      this.prisma.feeCharge.findMany({ where: { schoolId: school.id }, orderBy: [{ term: { startsOn: "desc" } }, { name: "asc" }], include: { classArm: { select: { name: true, grade: { select: { name: true } }, academicYear: { select: { name: true } } } }, term: { select: { name: true, academicYearId: true } } } }),
      this.prisma.feePayment.findMany({ where: { schoolId: school.id }, orderBy: { createdAt: "desc" }, take: 200, include: { student: { select: { firstName: true, lastName: true, studentNumber: true } }, feeCharge: { select: { name: true, classArm: { select: { name: true, grade: { select: { name: true } } } } } } } }),
      this.prisma.studentEnrollment.findMany({ where: { schoolId: school.id, status: "ACTIVE", classArm: { schoolId: school.id }, student: { schoolId: school.id } }, orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }], select: { classArmId: true, academicYearId: true, student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } } } }),
    ]);
    return { school: { id: school.id, name: school.name, slug: school.slug }, charges, payments, students };
  }

  async createCharge(slug: string, user: AuthenticatedUser, input: CreateFeeChargeDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const name = input.name.trim();
    if (!name) throw new BadRequestException("Charge name is required.");
    const [classArm, term] = await Promise.all([
      this.prisma.classArm.findFirst({ where: { id: input.classArmId, schoolId: school.id }, select: { id: true, academicYearId: true } }),
      this.prisma.term.findFirst({ where: { id: input.termId, academicYear: { schoolId: school.id } }, select: { id: true, academicYearId: true } }),
    ]);
    if (!classArm || !term) throw new NotFoundException("Class or term was not found in this school.");
    if (classArm.academicYearId !== term.academicYearId) throw new BadRequestException("The selected term does not belong to the class academic year.");
    if (!Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0) throw new BadRequestException("Charge amount must be a positive whole number of kobo.");
    return this.prisma.$transaction(async (tx) => {
      const charge = await tx.feeCharge.create({ data: { schoolId: school.id, classArmId: classArm.id, termId: term.id, name, amountKobo: input.amountKobo, dueAt: input.dueAt ? new Date(input.dueAt) : null, createdByAuthId: user.id } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, action: "school.fee.charge.created", entityType: "fee_charge", entityId: charge.id, details: { schoolId: school.id, amountKobo: charge.amountKobo } } });
      return charge;
    });
  }

  async recordPayment(slug: string, user: AuthenticatedUser, input: RecordFeePaymentDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const reference = input.reference.trim();
    if (!reference) throw new BadRequestException("Payment reference is required for reconciliation.");
    if (!Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0) throw new BadRequestException("Payment amount must be a positive whole number of kobo.");
    const charge = await this.prisma.feeCharge.findFirst({ where: { id: input.feeChargeId, schoolId: school.id }, select: { id: true, classArmId: true, amountKobo: true, term: { select: { academicYearId: true } } } });
    if (!charge) throw new NotFoundException("Fee charge not found in this school.");
    const enrollment = await this.prisma.studentEnrollment.findFirst({ where: { schoolId: school.id, studentId: input.studentId, classArmId: charge.classArmId, academicYearId: charge.term.academicYearId, student: { schoolId: school.id } }, select: { id: true } });
    if (!enrollment) throw new BadRequestException("Student was not enrolled in the class for this charge.");
    const existingAmount = await this.prisma.feePayment.aggregate({ where: { schoolId: school.id, feeChargeId: charge.id, studentId: input.studentId, status: { in: [FeePaymentStatus.PENDING, FeePaymentStatus.CONFIRMED] } }, _sum: { amountKobo: true } });
    if ((existingAmount._sum.amountKobo ?? 0) + input.amountKobo > charge.amountKobo) throw new BadRequestException("Recorded payments cannot exceed the student’s remaining charge balance.");
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.feePayment.create({ data: { schoolId: school.id, feeChargeId: charge.id, studentId: input.studentId, amountKobo: input.amountKobo, method: input.method, reference, note: input.note?.trim() || null, recordedByAuthId: user.id } });
        await tx.auditEvent.create({ data: { actorAuthId: user.id, action: "school.fee.payment.recorded", entityType: "fee_payment", entityId: row.id, details: { schoolId: school.id, reference, amountKobo: row.amountKobo } } });
        return row;
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") throw new ConflictException("That payment reference has already been recorded for this school.");
      throw error;
    }
  }

  async reconcile(slug: string, user: AuthenticatedUser, paymentId: string, status: FeePaymentStatus, note?: string) {
    if (status === FeePaymentStatus.PENDING) throw new BadRequestException("Reconciliation must confirm or reject the payment.");
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.feePayment.findFirst({ where: { id: paymentId, schoolId: school.id }, select: { id: true, status: true } });
      if (!existing) throw new NotFoundException("Payment record not found in this school.");
      if (existing.status !== FeePaymentStatus.PENDING) throw new ConflictException("This payment has already been reconciled.");
      const changed = await tx.feePayment.updateMany({ where: { id: paymentId, schoolId: school.id, status: FeePaymentStatus.PENDING }, data: { status, reconciledAt: new Date(), reconciledByAuthId: user.id, ...(note?.trim() ? { note: note.trim() } : {}) } });
      if (!changed.count) throw new ConflictException("This payment was reconciled by another administrator.");
      await tx.auditEvent.create({ data: { actorAuthId: user.id, action: `school.fee.payment.${status.toLowerCase()}`, entityType: "fee_payment", entityId: paymentId, details: { schoolId: school.id, note: note?.trim() || null } } });
      return tx.feePayment.findUniqueOrThrow({ where: { id: paymentId } });
    });
  }

  async family(slug: string, user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email before viewing fee balances.");
    const school = await this.prisma.school.findUnique({ where: { slug }, select: { id: true, name: true, slug: true, status: true } });
    if (!school || school.status !== SchoolStatus.ACTIVE) throw new NotFoundException("Active school workspace not found.");
    const membership = await this.prisma.schoolMembership.findFirst({
      where: { schoolId: school.id, authUserId: user.id, role: SchoolMembershipRole.PARENT, status: SchoolMembershipStatus.ACTIVE,
        roleAssignments: { some: { role: { code: "PARENT", permissions: { some: { permission: { code: "guardian.child.read" } } } } } } },
      select: { guardianRelationships: { where: { schoolId: school.id, status: "ACTIVE" }, select: {
        studentId: true, permissions: true, student: { select: { firstName: true, lastName: true, studentNumber: true,
          enrollments: { where: { schoolId: school.id, classArm: { schoolId: school.id } }, orderBy: { academicYear: { startsOn: "desc" } }, select: {
            classArmId: true, academicYearId: true, classArm: { select: { name: true, grade: { select: { name: true } } } }, academicYear: { select: { name: true } },
          } },
        } },
      } } },
    });
    if (!membership) throw new ForbiddenException("An active parent membership is required.");
    const children = await Promise.all(membership.guardianRelationships.filter((link) => (link.permissions as Record<string, boolean>).finance === true).map(async (link) => {
      const combinations = new Map(link.student.enrollments.map((enrollment) => [`${enrollment.classArmId}:${enrollment.academicYearId}`, enrollment]));
      const charges = combinations.size ? await this.prisma.feeCharge.findMany({ where: { schoolId: school.id, OR: [...combinations.values()].map((enrollment) => ({ classArmId: enrollment.classArmId, term: { academicYearId: enrollment.academicYearId } })) }, orderBy: [{ term: { startsOn: "desc" } }, { name: "asc" }], include: { term: { select: { name: true, academicYear: { select: { name: true } } } }, classArm: { select: { name: true, grade: { select: { name: true } } } }, payments: { where: { schoolId: school.id, studentId: link.studentId }, orderBy: { createdAt: "desc" }, select: { id: true, amountKobo: true, method: true, status: true, reference: true, note: true, createdAt: true, reconciledAt: true } } } }) : [];
      return { studentId: link.studentId, student: link.student, charges: charges.map((charge) => { const paidKobo = charge.payments.filter((payment) => payment.status === FeePaymentStatus.CONFIRMED).reduce((sum, payment) => sum + payment.amountKobo, 0); return { ...charge, paidKobo, balanceKobo: Math.max(0, charge.amountKobo - paidKobo) }; }) };
    }));
    return { school, children };
  }

  async initializePaystack(slug: string, user: AuthenticatedUser, feeChargeId: string, studentId: string) {
    if (!user.emailConfirmedAt || !user.email) throw new ForbiddenException("A verified parent email is required to start checkout.");
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) throw new NotFoundException("Online checkout is not configured for this environment yet.");
    const school = await this.prisma.school.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!school || school.status !== SchoolStatus.ACTIVE) throw new NotFoundException("Active school workspace not found.");
    const link = await this.prisma.guardianRelationship.findFirst({ where: { schoolId: school.id, studentId, status: "ACTIVE", guardianMembership: { authUserId: user.id, role: SchoolMembershipRole.PARENT, status: SchoolMembershipStatus.ACTIVE, roleAssignments: { some: { role: { code: "PARENT", permissions: { some: { permission: { code: "guardian.child.read" } } } } } } } }, select: { permissions: true } });
    if (!link || (link.permissions as Record<string, boolean>).finance !== true) throw new ForbiddenException("This child’s finance information is not linked to your account.");
    const charge = await this.prisma.feeCharge.findFirst({ where: { id: feeChargeId, schoolId: school.id, isActive: true, classArm: { studentEnrollments: { some: { schoolId: school.id, studentId } } } }, select: { id: true, name: true, amountKobo: true, classArmId: true, term: { select: { academicYearId: true } } } });
    if (!charge) throw new NotFoundException("Active fee charge not found for this child.");
    const enrollment = await this.prisma.studentEnrollment.findFirst({ where: { schoolId: school.id, studentId, classArmId: charge.classArmId, academicYearId: charge.term.academicYearId }, select: { id: true } });
    if (!enrollment) throw new ForbiddenException("This child is not enrolled for the fee charge’s academic year.");
    const totals = await this.prisma.feePayment.aggregate({ where: { schoolId: school.id, feeChargeId, studentId, status: { in: [FeePaymentStatus.CONFIRMED, FeePaymentStatus.PENDING] } }, _sum: { amountKobo: true } });
    const amountKobo = charge.amountKobo - (totals._sum.amountKobo ?? 0);
    if (amountKobo <= 0) throw new ConflictException("There is no outstanding balance for this charge.");
    const pending = await this.prisma.feePayment.findFirst({ where: { schoolId: school.id, feeChargeId, studentId, method: "PAYSTACK", status: FeePaymentStatus.PENDING }, select: { id: true } });
    if (pending) throw new ConflictException("A Paystack checkout for this charge is already pending. Complete it or wait for it to expire.");
    const portal = (process.env.SCHOOL_PORTAL_ORIGIN?.trim() || process.env.WEB_ORIGIN?.split(",")[0]?.trim())?.replace(/\/+$/, "");
    if (!portal) throw new NotFoundException("SCHOOL_PORTAL_ORIGIN or WEB_ORIGIN is not configured for the API.");
    const reference = "SS-" + randomUUID();
    const payment = await this.prisma.feePayment.create({ data: { schoolId: school.id, feeChargeId, studentId, amountKobo, method: "PAYSTACK", status: FeePaymentStatus.PENDING, reference, recordedByAuthId: user.id, note: "Paystack checkout initialized." } });
    try {
      const response = await fetch("https://api.paystack.co/transaction/initialize", { method: "POST", headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" }, body: JSON.stringify({ email: user.email, amount: amountKobo, currency: "NGN", reference, callback_url: portal + "/s/" + encodeURIComponent(slug) + "/workspace/parent/dashboard" , metadata: { feePaymentId: payment.id, schoolId: school.id, studentId, feeChargeId } }) });
      const result = await response.json() as { status?: boolean; message?: string; data?: { authorization_url?: string } };
      if (!response.ok || !result.status || !result.data?.authorization_url) throw new Error(result.message || "Paystack checkout could not be initialized.");
      return { reference, authorizationUrl: result.data.authorization_url, amountKobo };
    } catch (error) {
      await this.prisma.feePayment.updateMany({ where: { id: payment.id, status: FeePaymentStatus.PENDING }, data: { status: FeePaymentStatus.REJECTED, reconciledAt: new Date(), note: "Paystack initialization failed." } });
      throw new NotFoundException(error instanceof Error ? error.message : "Paystack checkout could not be initialized.");
    }
  }

  async verifyPaystack(slug: string, user: AuthenticatedUser, reference: string) {
    const school = await this.prisma.school.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!school || school.status !== SchoolStatus.ACTIVE) throw new NotFoundException("Active school workspace not found.");
    const payment = await this.prisma.feePayment.findFirst({
      where: { schoolId: school.id, reference, method: "PAYSTACK" },
      include: {
        student: {
          select: {
            guardianLinks: {
              where: { schoolId: school.id, status: "ACTIVE", guardianMembership: { authUserId: user.id, role: SchoolMembershipRole.PARENT, status: SchoolMembershipStatus.ACTIVE } },
              select: { permissions: true },
            },
          },
        },
      },
    });
    if (!payment || !payment.student.guardianLinks.some((link) => (link.permissions as Record<string, boolean>).finance === true)) throw new ForbiddenException("Payment record is not available to this parent account.");
    if (payment.status === FeePaymentStatus.CONFIRMED) return { reference, status: payment.status };
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) throw new NotFoundException("Online checkout is not configured for this environment yet.");
    const response = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), { headers: { Authorization: "Bearer " + secret } });
    const result = await response.json() as { status?: boolean; message?: string; data?: { status?: string; amount?: number; currency?: string; reference?: string } };
    if (!response.ok || !result.status || !result.data) throw new NotFoundException(result.message || "Paystack could not verify this transaction yet.");
    const verified = result.data;
    if (verified.reference !== payment.reference || verified.amount !== payment.amountKobo || verified.currency !== "NGN") throw new ConflictException("Paystack verification did not match this school payment amount and currency.");
    if (verified.status === "success") await this.confirmPaystackPayment(payment.id, school.id, user.id);
    else if (verified.status === "failed") await this.rejectPaystackPayment(payment.id, school.id, user.id);
    const updated = await this.prisma.feePayment.findUniqueOrThrow({ where: { id: payment.id }, select: { status: true } });
    return { reference, status: updated.status };
  }

  async handlePaystackWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>) {
    const signingSecret = process.env.PAYSTACK_WEBHOOK_SECRET;
    const legacySecret = process.env.PAYSTACK_SECRET_KEY;
    const newSignature = headers["paystack-signature"];
    const oldSignature = headers["x-paystack-signature"];
    let valid = false;
    if (typeof newSignature === "string" && signingSecret) {
      const parts = Object.fromEntries(newSignature.split(",").map((part) => { const index = part.indexOf("="); return index < 0 ? ["", ""] : [part.slice(0, index).trim(), part.slice(index + 1).trim()]; }));
      const timestamp = Number(parts.t);
      if (Number.isFinite(timestamp) && Math.abs(Date.now() / 1000 - timestamp) <= 300) {
        const expected = createHmac("sha512", signingSecret).update(String(parts.t) + ".").update(rawBody).digest();
        valid = (newSignature.match(/v1=[^,]+/g) ?? []).some((part) => { const value = part.slice(3).split(":").at(-1) ?? ""; const actual = Buffer.from(value, "hex"); return actual.length === expected.length && timingSafeEqual(expected, actual); });
      }
    } else if (typeof oldSignature === "string" && legacySecret) {
      const expected = createHmac("sha512", legacySecret).update(rawBody).digest();
      const actual = Buffer.from(oldSignature, "hex");
      valid = actual.length === expected.length && timingSafeEqual(expected, actual);
    }
    if (!valid) throw new ForbiddenException("Invalid Paystack webhook signature.");
    const event = JSON.parse(rawBody.toString("utf8")) as { event?: string; data?: { reference?: string; status?: string; amount?: number; currency?: string } };
    const data = event.data;
    if (event.event !== "charge.success" || !data?.reference || data.status !== "success") return { received: true };
    const payment = await this.prisma.feePayment.findFirst({ where: { reference: data.reference, method: "PAYSTACK" }, select: { id: true, schoolId: true, amountKobo: true, status: true } });
    if (!payment || data.amount !== payment.amountKobo || data.currency !== "NGN") return { received: true };
    await this.confirmPaystackPayment(payment.id, payment.schoolId, null);
    return { received: true };
  }

  private async confirmPaystackPayment(paymentId: string, schoolId: string, actorAuthId: string | null) {
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.feePayment.updateMany({ where: { id: paymentId, schoolId, method: "PAYSTACK", status: FeePaymentStatus.PENDING }, data: { status: FeePaymentStatus.CONFIRMED, reconciledAt: new Date(), reconciledByAuthId: actorAuthId } });
      if (changed.count) await tx.auditEvent.create({ data: { actorAuthId, action: "school.fee.payment.paystack_confirmed", entityType: "fee_payment", entityId: paymentId, details: { schoolId } } });
    });
  }

  private async rejectPaystackPayment(paymentId: string, schoolId: string, actorAuthId: string) {
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.feePayment.updateMany({ where: { id: paymentId, schoolId, method: "PAYSTACK", status: FeePaymentStatus.PENDING }, data: { status: FeePaymentStatus.REJECTED, reconciledAt: new Date(), reconciledByAuthId: actorAuthId } });
      if (changed.count) await tx.auditEvent.create({ data: { actorAuthId, action: "school.fee.payment.paystack_failed", entityType: "fee_payment", entityId: paymentId, details: { schoolId } } });
    });
  }
}
