import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, EnrollmentStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { publishStudentFamilyUpdate } from "./student-family-updates";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";

@Injectable()
export class StudentDisciplineService {
  constructor(private readonly prisma: PrismaService) {}

  async suspend(slug: string, user: AuthenticatedUser, studentId: string, reason: string, notice: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    return this.prisma.$transaction(async (tx) => {
      const student = await tx.student.findFirst({ where: { id: studentId, schoolId: school.id, enrollments: { some: { status: EnrollmentStatus.ACTIVE } } }, select: { id: true } });
      if (!student) throw new NotFoundException("Enrolled student not found.");
      if (await tx.studentDiscipline.findFirst({ where: { studentId, schoolId: school.id, kind: "SUSPENSION", reinstatedAt: null } }))
        throw new ConflictException("This student is already suspended.");
      const record = await tx.studentDiscipline.create({ data: { schoolId: school.id, studentId, reason: reason.trim(), notice: notice.trim(), suspendedByAuthId: user.id } });
      await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId, kind: "SUSPENDED",
        title: "Learning access suspended", message: "The school has temporarily suspended this student’s learning access. Contact the school for details." });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "student.suspended", entityType: "student_discipline", entityId: record.id, details: { schoolId: school.id, studentId } } });
      return record;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) throw new ConflictException("The student record changed. Refresh and try again.");
      throw error;
    });
  }

  async reinstate(slug: string, user: AuthenticatedUser, studentId: string, reason: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.studentDiscipline.findFirst({ where: { schoolId: school.id, studentId, kind: "SUSPENSION", reinstatedAt: null } });
      if (!record) throw new ConflictException("No active suspension exists.");
      const result = await tx.studentDiscipline.updateMany({ where: { id: record.id, reinstatedAt: null }, data: { reinstatedAt: new Date(), reinstatedByAuthId: user.id, reinstatementReason: reason.trim() } });
      if (!result.count) throw new ConflictException("This suspension has already ended.");
      await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId, kind: "REINSTATED",
        title: "Learning access restored", message: "The school has reinstated this student’s learning access." });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "student.reinstated", entityType: "student_discipline", entityId: record.id, details: { schoolId: school.id, studentId } } });
      return { id: record.id };
    });
  }
}
