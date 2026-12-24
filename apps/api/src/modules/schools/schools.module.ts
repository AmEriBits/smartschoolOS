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

@Module({
  imports: [AuthModule],
  controllers: [
    PlatformSchoolsController,
    PlatformOperatorsController,
    SchoolApplicationsController,
    OrganisationsController,
    SchoolsController,
    SchoolSetupController,
    SchoolPeopleController,
    TeacherWorkspaceController,
    StudentWorkspaceController,
    ParentWorkspaceController,
    ParentFamilyWorkspaceController,
    InvitationsController,
    InvitationExpiryCronController,
  ],
  providers: [
    SchoolApplicationService,
    SchoolSetupService,
    SchoolPeopleService,
    TeacherWorkspaceService,
    StudentWorkspaceService,
    ParentWorkspaceService,
    InvitationExpiryService,
    PlatformOperatorService,
  ],
})
export class SchoolsModule {}
