import { timingSafeEqual } from "node:crypto";
import { Controller, Get, Headers, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DisciplineCasesService } from "../school-setup/discipline-cases.service";
import { NotificationEmailService } from "./notification-email.service";
import { InvitationExpiryService } from "../school-setup/invitation-expiry.service";

@Controller("internal/cron")
export class InvitationExpiryCronController {
  constructor(
    private readonly config: ConfigService,
    private readonly expiry: InvitationExpiryService,
    private readonly emails: NotificationEmailService,
    private readonly discipline: DisciplineCasesService,
  ) {}

  @Get("invitations/expire")
  async run(@Headers("authorization") authorization?: string) {
    const secret = this.config.get<string>("CRON_SECRET")?.trim();
    if (!secret) {
      throw new ServiceUnavailableException("Invitation expiry schedule is not configured.");
    }

    const expected = Buffer.from(`Bearer ${secret}`);
    const received = Buffer.from(authorization ?? "");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      throw new UnauthorizedException();
    }

    const expiry = await this.expiry.runNow();
    const discipline = await this.discipline.expire();
    const email = await this.emails.dispatch();
    const delivery = await this.emails.reconcile();
    return { expiry, discipline, email, delivery };
  }
}
