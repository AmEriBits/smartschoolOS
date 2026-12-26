import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../database/prisma.service";

@Injectable()
export class NotificationEmailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationEmailService.name);
  private timer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  onModuleInit() {
    // Long-running local servers retry periodically. Serverless deployments use the cron route.
    if (!this.config.get("VERCEL")) {
      this.timer = setInterval(() => void this.dispatch().catch(() => this.logger.warn("Email dispatch failed.")), 60_000);
      this.timer.unref();
    }
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async dispatch() {
    const key = this.config.get<string>("RESEND_API_KEY")?.trim();
    const from = this.config.get<string>("NOTIFICATION_EMAIL_FROM")?.trim();
    if (!key || !from) return { configured: false, sent: 0 };
    const now = new Date();
    const stale = new Date(now.getTime() - 5 * 60_000);
    const pending = await this.prisma.notificationEmail.findMany({
      where: { sentAt: null, nextAttemptAt: { lte: now }, OR: [{ claimedAt: null }, { claimedAt: { lt: stale } }] },
      orderBy: { createdAt: "asc" }, take: 25,
    });
    let sent = 0;
    for (const email of pending) {
      const claim = await this.prisma.notificationEmail.updateMany({
        where: { id: email.id, sentAt: null, OR: [{ claimedAt: null }, { claimedAt: { lt: stale } }] },
        data: { claimedAt: now, attempts: { increment: 1 } },
      });
      if (!claim.count) continue;
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": email.id },
          body: JSON.stringify({ from, to: [email.recipient], subject: email.subject, text: email.body }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`);
        await this.prisma.notificationEmail.update({ where: { id: email.id }, data: { sentAt: new Date(), claimedAt: null, lastError: null } });
        sent++;
      } catch {
        const delay = Math.min(60, 2 ** Math.min(email.attempts + 1, 6)) * 60_000;
        await this.prisma.notificationEmail.update({ where: { id: email.id }, data: {
          claimedAt: null, nextAttemptAt: new Date(Date.now() + delay), lastError: "Email delivery failed; retry scheduled.",
        } });
      }
    }
    return { configured: true, sent };
  }
}
