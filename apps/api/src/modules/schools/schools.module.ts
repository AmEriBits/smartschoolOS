import { AiTeachingController } from "../school-setup/ai-teaching.controller";
import { AiTeachingService } from "../school-setup/ai-teaching.service";
import { LessonPlannerController } from "../school-setup/lesson-planner.controller";
import { LessonPlannerService } from "../school-setup/lesson-planner.service";
import { LessonStorageService } from "../school-setup/lesson-storage.service";
import { CurriculumController } from "../school-setup/curriculum.controller";
import { CurriculumService } from "../school-setup/curriculum.service";
import { TimetableController } from "../school-setup/timetable.controller";
import { TimetableService } from "../school-setup/timetable.service";
import { FamilyPushController } from "../school-setup/family-push.controller";
import { FamilyPushService } from "../school-setup/family-push.service";
import { PlacementRenewalsController } from "./placement-renewals.controller";
import { PlacementRenewalsService } from "./placement-renewals.service";
import { ExternalTransfersController } from "../school-setup/external-transfers.controller";
import { ExternalTransfersService } from "../school-setup/external-transfers.service";
import { AttendanceController } from "../school-setup/attendance.controller";
import { AttendanceService } from "../school-setup/attendance.service";
import { AssessmentsController } from "../school-setup/assessments.controller";
import { AssessmentsService } from "../school-setup/assessments.service";
import { ReportCardsController } from "../school-setup/report-cards.controller";
import { ReportCardsService } from "../school-setup/report-cards.service";
import { StudentProgressController } from "../school-setup/student-progress.controller";
import { StudentProgressService } from "../school-setup/student-progress.service";
import { FeesController, PaystackWebhookController } from "../school-setup/fees.controller";
import { FeesService } from "../school-setup/fees.service";
import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module";
import { PlatformSchoolsController } from "./platform-schools.controller";
import { SchoolApplicationsController } from "./school-applications.controller";
import { OrganisationsController } from "./organisations.controller";
import { SchoolApplicationService } from "./school-application.service";
import { SchoolsController } from "./schools.controller";
import { SchoolSetupController } from "../school-setup/school-setup.controller";
import { SchoolSetupService } from "../school-setup/school-setup.service";
import { SchoolPeopleController } from "../school-setup/school-people.controller";
import { SchoolPeopleService } from "../school-setup/school-people.service";
import { TeacherWorkspaceController } from "../school-setup/teacher-workspace.controller";
import { TeacherWorkspaceService } from "../school-setup/teacher-workspace.service";
import { StudentWorkspaceController } from "../school-setup/student-workspace.controller";
import { StudentWorkspaceService } from "../school-setup/student-workspace.service";
import {
  ParentFamilyWorkspaceController,
  ParentWorkspaceController,
} from "../school-setup/parent-workspace.controller";
import { ParentWorkspaceService } from "../school-setup/parent-workspace.service";
import { InvitationExpiryService } from "../school-setup/invitation-expiry.service";
import { InvitationsController } from "./invitations.controller";
import { InvitationExpiryCronController } from "./invitation-expiry-cron.controller";
import { PlatformOperatorsController } from "./platform-operators.controller";
import { PlatformOperatorService } from "./platform-operator.service";
import { TransferCronController } from "./transfer-cron.controller";
import { SchoolTransfersController } from "./school-transfers.controller";
import { FamilyInboxController } from "../school-setup/family-inbox.controller";
import { FamilyInboxService } from "../school-setup/family-inbox.service";
import { DisciplineCasesController } from "../school-setup/discipline-cases.controller";
import { DisciplineCasesService } from "../school-setup/discipline-cases.service";
import { StudentDisciplineController } from "../school-setup/student-discipline.controller";
import { StudentDisciplineService } from "../school-setup/student-discipline.service";
import { TeacherPlacementsService } from "./teacher-placements.service";
import { TeacherPlacementsController } from "./teacher-placements.controller";
import { NotificationEmailService } from "./notification-email.service";
import { SchoolTransfersService } from "./school-transfers.service";
import { PlatformBillingController, PlatformBillingPaystackWebhookController, SchoolPlatformBillingController } from "./platform-billing.controller";
import { PlatformBillingService } from "./platform-billing.service";

@Module({
  imports: [AuthModule],
  controllers: [
    AiTeachingController,
    LessonPlannerController,
    CurriculumController,
    TimetableController,
    FamilyPushController,
    PlacementRenewalsController,
    ExternalTransfersController,
    AttendanceController,
    AssessmentsController,
    ReportCardsController,
    StudentProgressController,
    FeesController,
    PaystackWebhookController,
    PlatformSchoolsController,
    PlatformOperatorsController,
    PlatformBillingController,
    SchoolPlatformBillingController,
    PlatformBillingPaystackWebhookController,
    SchoolApplicationsController,
    OrganisationsController,
    SchoolTransfersController,
    TransferCronController,
    TeacherPlacementsController,
    SchoolsController,
    SchoolSetupController,
    SchoolPeopleController,
    StudentDisciplineController,
    FamilyInboxController,
    DisciplineCasesController,
    TeacherWorkspaceController,
    StudentWorkspaceController,
    ParentWorkspaceController,
    ParentFamilyWorkspaceController,
    InvitationsController,
    InvitationExpiryCronController,
  ],
  providers: [
    AiTeachingService,
    LessonPlannerService,
    LessonStorageService,
    CurriculumService,
    TimetableService,
    FamilyPushService,
    PlacementRenewalsService,
    ExternalTransfersService,
    AttendanceService,
    AssessmentsService,
    ReportCardsService,
    StudentProgressService,
    FeesService,
    SchoolApplicationService,
    SchoolTransfersService,
    TeacherPlacementsService,
    NotificationEmailService,
    SchoolSetupService,
    SchoolPeopleService,
    StudentDisciplineService,
    FamilyInboxService,
    DisciplineCasesService,
    TeacherWorkspaceService,
    StudentWorkspaceService,
    ParentWorkspaceService,
    InvitationExpiryService,
    PlatformOperatorService,
    PlatformBillingService,
  ],
})
export class SchoolsModule {}
