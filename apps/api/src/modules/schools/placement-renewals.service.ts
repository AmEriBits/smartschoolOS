import { BadRequestException, ConflictException, Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Prisma, TeacherPlacementStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "./authorize-school-admin";

@Injectable()
export class PlacementRenewalsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService) {}
  onModuleInit() {
    if (!process.env.VERCEL) {
      this.timer = setInterval(() => void this.executeDue().catch(() => undefined), 60_000);
      this.timer.unref();
    }
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async options(slug: string, actor: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    const [placements, offerings, rules] = await Promise.all([
      this.prisma.teacherPlacement.findMany({ where: { schoolId: school.id, kind: "TEMPORARY", status: "APPROVED", cancelledAt: null },
        select: { id: true, subjectOfferingId: true, endsAt: true } }),
      this.prisma.subjectOffering.findMany({ where: { schoolId: school.id }, select: { id: true, subjectId: true,
        subject: { select: { name: true } }, classArm: { select: { name: true, grade: { select: { name: true } }, campusId: true } },
        term: { select: { name: true, startsOn: true, endsOn: true } } } }),
      this.prisma.teacherPlacementRenewal.findMany({ where: { schoolId: school.id }, orderBy: { createdAt: "desc" }, take: 100 }),
    ]);
    const sources = placements.map(p => {
      const current = offerings.find(o => o.id === p.subjectOfferingId);
      const targets = current ? offerings.filter(o => o.subjectId === current.subjectId && o.classArm.name === current.classArm.name &&
        o.classArm.grade.name === current.classArm.grade.name && o.classArm.campusId === current.classArm.campusId &&
        o.term.startsOn > current.term.endsOn && o.term.endsOn > new Date()) : [];
      return { id: p.id, current, targets };
    }).filter(p => p.current && p.targets.length);
    return { sources, rules };
  }

  async create(slug: string, actor: AuthenticatedUser, sourceId: string, targetId: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.$transaction(async tx => {
      const source = await tx.teacherPlacement.findFirst({ where: { id: sourceId, schoolId: school.id,
        status: "APPROVED", kind: "TEMPORARY", cancelledAt: null } });
      const [current, target] = await Promise.all([
        source ? tx.subjectOffering.findFirst({ where: { id: source.subjectOfferingId, schoolId: school.id }, include: { classArm: true, term: true } }) : null,
        tx.subjectOffering.findFirst({ where: { id: targetId, schoolId: school.id }, include: { classArm: true, term: true } }),
      ]);
      if (!source || !current || !target || !source.endsAt || current.subjectId !== target.subjectId ||
        current.classArm.name !== target.classArm.name || current.classArm.gradeId !== target.classArm.gradeId ||
        current.classArm.campusId !== target.classArm.campusId || target.term.startsOn <= current.term.endsOn ||
        target.term.endsOn <= new Date() || source.endsAt > target.term.startsOn) {
        throw new BadRequestException("Choose a matching future term offering after the current placement ends.");
      }
      const previous = await tx.teacherPlacementRenewal.findUnique({ where: { sourcePlacementId: sourceId } });
      if (previous && (!previous.cancelledAt || previous.generatedPlacementId))
        throw new ConflictException("This placement already has a renewal rule.");
      const dueAt = new Date(Math.max(Date.now(), target.term.startsOn.getTime() - 7 * 86400000));
      const rule = previous
        ? await tx.teacherPlacementRenewal.update({ where: { id: previous.id }, data: {
            targetOfferingId: targetId, dueAt, createdByAuthId: actor.id, cancelledAt: null, lastError: null,
          } })
        : await tx.teacherPlacementRenewal.create({ data: { schoolId: school.id, sourcePlacementId: sourceId,
            targetOfferingId: targetId, dueAt, createdByAuthId: actor.id } });
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "teacher.renewal.scheduled",
        entityType: "teacher_renewal", entityId: rule.id, details: { schoolId: school.id, sourceId, targetId } } });
      return rule;
    }, { isolationLevel: "Serializable" }).catch(error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code))
        throw new ConflictException("The renewal changed. Refresh and retry.");
      throw error;
    });
  }

  async cancel(slug: string, actor: AuthenticatedUser, id: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.$transaction(async tx => {
      const changed = await tx.teacherPlacementRenewal.updateMany({ where: { id, schoolId: school.id, generatedPlacementId: null, cancelledAt: null },
        data: { cancelledAt: new Date() } });
      if (!changed.count) throw new ConflictException("Only unprocessed renewals can be cancelled.");
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, action: "teacher.renewal.cancelled",
        entityType: "teacher_renewal", entityId: id, details: { schoolId: school.id } } });
      return { id };
    });
  }

  async executeDue() {
    const due = await this.prisma.teacherPlacementRenewal.findMany({ where: { dueAt: { lte: new Date() },
      cancelledAt: null, generatedPlacementId: null }, select: { id: true }, take: 100 });
    let generated = 0;
    for (const row of due) {
      const result = await this.prisma.$transaction(async tx => {
        const rule = await tx.teacherPlacementRenewal.findFirst({ where: { id: row.id, cancelledAt: null, generatedPlacementId: null } });
        if (!rule) return false;
        const [source, target] = await Promise.all([
          tx.teacherPlacement.findFirst({ where: { id: rule.sourcePlacementId, schoolId: rule.schoolId, status: "APPROVED", cancelledAt: null },
            include: { school: true } }),
          tx.subjectOffering.findFirst({ where: { id: rule.targetOfferingId, schoolId: rule.schoolId, school: { status: "ACTIVE" } }, include: { term: true } }),
        ]);
        if (!source || !target || target.term.endsOn < new Date(new Date().toISOString().slice(0, 10))) {
          await tx.teacherPlacementRenewal.update({ where: { id: rule.id }, data: { lastError: "Source or target is no longer available." } });
          return false;
        }
        const startsAt = target.term.startsOn;
        const endsAt = new Date(target.term.endsOn.getTime() + 86400000);
        const existing = await tx.teacherPlacement.findFirst({ where: { teacherMembershipId: source.teacherMembershipId,
          subjectOfferingId: target.id, cancelledAt: null, status: { in: ["PENDING", "APPROVED"] } } });
        if (existing) {
          await tx.teacherPlacementRenewal.update({ where: { id: rule.id }, data: { lastError: "A placement already exists for the next offering." } });
          return false;
        }
        const placement = await tx.teacherPlacement.create({ data: { schoolId: rule.schoolId, teacherMembershipId: source.teacherMembershipId,
          subjectOfferingId: target.id, startsAt, endsAt, kind: "TEMPORARY", status: TeacherPlacementStatus.PENDING,
          reason: "Scheduled next-term renewal", createdByAuthId: rule.createdByAuthId } });
        await tx.teacherPlacementRenewal.update({ where: { id: rule.id }, data: { generatedPlacementId: placement.id, lastError: null } });
        await tx.auditEvent.create({ data: { actorAuthId: rule.createdByAuthId, action: "teacher.renewal.generated",
          entityType: "teacher_renewal", entityId: rule.id, details: { schoolId: rule.schoolId, placementId: placement.id } } });
        return true;
      }, { isolationLevel: "Serializable" }).catch(() => false);
      if (result) generated++;
    }
    return { generated };
  }
}
