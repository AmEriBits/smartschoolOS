import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";

export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };

type WebPushModule = typeof import("web-push");
const importEsm = new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<WebPushModule>;

function supportedEndpoint(value: string) {
  try {
    const url = new URL(value);
    const hosts = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      (hosts.includes(url.hostname) || url.hostname.endsWith(".notify.windows.com"));
  } catch { return false; }
}

@Injectable()
export class FamilyPushService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}
  publicKey() {
    const key = this.config.get<string>("WEB_PUSH_PUBLIC_KEY")?.trim();
    const ready = Boolean(key && this.config.get<string>("WEB_PUSH_PRIVATE_KEY")?.trim() && this.config.get<string>("WEB_PUSH_SUBJECT")?.trim());
    return { publicKey: ready ? key : null };
  }

  async subscribe(user: AuthenticatedUser, input: PushSubscriptionInput) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email first.");
    if (!supportedEndpoint(input.endpoint) || !/^[A-Za-z0-9_-]{40,200}$/.test(input.keys.p256dh) ||
      !/^[A-Za-z0-9_-]{16,100}$/.test(input.keys.auth)) throw new BadRequestException("Unsupported browser subscription.");
    const parent = await this.prisma.schoolMembership.findFirst({ where: { authUserId: user.id, role: "PARENT", status: "ACTIVE",
      school: { status: "ACTIVE" } }, select: { id: true } });
    if (!parent) throw new ForbiddenException("An active parent workspace is required.");
    await this.prisma.$transaction(async tx => {
      const existing = await tx.familyPushSubscription.findUnique({ where: { endpoint: input.endpoint } });
      if (existing && existing.authUserId !== user.id) await tx.familyPushDelivery.deleteMany({ where: { subscriptionId: existing.id, sentAt: null } });
      await tx.familyPushSubscription.upsert({ where: { endpoint: input.endpoint },
        create: { authUserId: user.id, endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth },
        update: { authUserId: user.id, p256dh: input.keys.p256dh, auth: input.keys.auth } });
    });
    return { subscribed: true };
  }

  async unsubscribe(user: AuthenticatedUser, endpoint: string) {
    await this.prisma.familyPushSubscription.deleteMany({ where: { authUserId: user.id, endpoint } });
    return { subscribed: false };
  }

  async dispatch() {
    const publicKey = this.config.get<string>("WEB_PUSH_PUBLIC_KEY")?.trim();
    const privateKey = this.config.get<string>("WEB_PUSH_PRIVATE_KEY")?.trim();
    const subject = this.config.get<string>("WEB_PUSH_SUBJECT")?.trim();
    if (!publicKey || !privateKey || !subject) return { configured: false, sent: 0 };
    const { sendNotification } = await importEsm("web-push");
    const now = new Date(), stale = new Date(now.getTime() - 5 * 60000);
    const rows = await this.prisma.familyPushDelivery.findMany({ where: { sentAt: null, nextAttemptAt: { lte: now },
      OR: [{ claimedAt: null }, { claimedAt: { lt: stale } }] }, include: { subscription: true }, take: 25, orderBy: { createdAt: "asc" } });
    let sent = 0;
    for (const row of rows) {
      const claim = await this.prisma.familyPushDelivery.updateMany({ where: { id: row.id, sentAt: null,
        OR: [{ claimedAt: null }, { claimedAt: { lt: stale } }] }, data: { claimedAt: now, attempts: { increment: 1 } } });
      if (!claim.count) continue;
      try {
        await sendNotification({ endpoint: row.subscription.endpoint, keys: { p256dh: row.subscription.p256dh, auth: row.subscription.auth } },
          JSON.stringify({ title: "SmartSchools", body: "Your school has posted a family update.", path: "/schools" }),
          { vapidDetails: { subject, publicKey, privateKey }, TTL: 3600 });
        await this.prisma.familyPushDelivery.update({ where: { id: row.id }, data: { sentAt: new Date(), claimedAt: null } });
        sent++;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await this.prisma.familyPushSubscription.delete({ where: { id: row.subscriptionId } }).catch(() => undefined);
        else await this.prisma.familyPushDelivery.update({ where: { id: row.id }, data: { claimedAt: null,
          nextAttemptAt: new Date(Date.now() + Math.min(60, 2 ** Math.min(row.attempts + 1, 6)) * 60000) } }).catch(() => undefined);
      }
    }
    return { configured: true, sent };
  }
}
