import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { AuthenticatedRequest } from "../../auth/authenticated-request";
import { SupabaseAuthGuard } from "../../auth/supabase-auth.guard";
import {
  AssignTeacherDto,
  CreateStudentDto,
  InviteTeacherDto,
  InviteGuardianDto,
  ImportPeopleDto,
  LinkGuardianDto,
  RevokeGuardianRelationshipDto,
  TransferStudentDto,
} from "./school-people.dto";
import { NotificationEmailService } from "../schools/notification-email.service";
import { SchoolPeopleService } from "./school-people.service";

@Controller("schools/:schoolSlug/people")
@UseGuards(SupabaseAuthGuard)
export class SchoolPeopleController {
  constructor(private readonly people: SchoolPeopleService, private readonly emails: NotificationEmailService) {}

  @Get()
  list(@Param("schoolSlug") slug: string, @Req() request: AuthenticatedRequest) {
    return this.people.listPeople(slug, request.user);
  }

  @Post("import")
  importPeople(
    @Param("schoolSlug") slug: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: ImportPeopleDto,
  ) {
    return this.people.importPeople(slug, request.user, input);
  }

  @Post("teachers")
  inviteTeacher(
    @Param("schoolSlug") slug: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: InviteTeacherDto,
  ) {
    return this.people.inviteTeacher(slug, request.user, input);
  }

  @Post("teachers/:membershipId/invite")
  retryTeacherInvitation(
    @Param("schoolSlug") slug: string,
    @Param("membershipId", new ParseUUIDPipe()) membershipId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.people.retryTeacherInvitation(slug, request.user, membershipId);
  }

  @Post("teachers/:membershipId/end-access")
  endTeacherAccess(
    @Param("schoolSlug") slug: string,
    @Param("membershipId", new ParseUUIDPipe()) membershipId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.people.endTeacherAccess(slug, request.user, membershipId);
  }

  @Post("students")
  createStudent(
    @Param("schoolSlug") slug: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateStudentDto,
  ) {
    return this.people.createStudent(slug, request.user, input);
  }

  @Post("students/:studentId/transfer")
  async transferStudent(
    @Param("schoolSlug") slug: string,
    @Param("studentId", new ParseUUIDPipe()) studentId: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: TransferStudentDto,
  ) {
    const result = await this.people.transferStudent(slug, request.user, studentId, input);
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }

  @Post("students/:studentId/credentials")
  issueStudentCredentials(
    @Param("schoolSlug") slug: string,
    @Param("studentId", new ParseUUIDPipe()) studentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.people.issueStudentCredentials(slug, request.user, studentId);
  }

  @Post("students/:studentId/guardians")
  linkGuardian(
    @Param("schoolSlug") slug: string,
    @Param("studentId", new ParseUUIDPipe()) studentId: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: LinkGuardianDto,
  ) {
    return this.people.linkGuardian(slug, request.user, studentId, input);
  }

  @Post("guardian-relationships/:relationshipId/revoke")
  revokeGuardianRelationship(
    @Param("schoolSlug") slug: string,
    @Param("relationshipId", new ParseUUIDPipe()) relationshipId: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: RevokeGuardianRelationshipDto,
  ) {
    return this.people.revokeGuardianRelationship(slug, request.user, relationshipId, input);
  }

  @Post("guardians")
  inviteGuardian(
    @Param("schoolSlug") slug: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: InviteGuardianDto,
  ) {
    return this.people.inviteGuardian(slug, request.user, input);
  }

  @Post("guardians/:membershipId/invite")
  retryGuardianInvitation(
    @Param("schoolSlug") slug: string,
    @Param("membershipId", new ParseUUIDPipe()) membershipId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.people.retryGuardianInvitation(slug, request.user, membershipId);
  }

  @Post("invitations/:invitationId/revoke")
  revokeInvitation(
    @Param("schoolSlug") slug: string,
    @Param("invitationId", new ParseUUIDPipe()) invitationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.people.revokeInvitation(slug, request.user, invitationId);
  }

  @Post("teacher-assignments")
  assignTeacher(
    @Param("schoolSlug") slug: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: AssignTeacherDto,
  ) {
    return this.people.assignTeacher(slug, request.user, input);
  }

  @Post("teacher-assignments/:assignmentId/remove")
  unassignTeacher(
    @Param("schoolSlug") slug: string,
    @Param("assignmentId", new ParseUUIDPipe()) assignmentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.people.unassignTeacher(slug, request.user, assignmentId);
  }
}
