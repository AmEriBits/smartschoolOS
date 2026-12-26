import { timingSafeEqual } from "node:crypto";
import { Controller, Get, Headers, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { SchoolTransfersService } from "./school-transfers.service";

@Controller("internal/cron/transfers")
export class TransferCronController {
  constructor(private readonly config: ConfigService, private readonly transfers: SchoolTransfersService) {}
  @Get("execute")
  run(@Headers("authorization") authorization?: string) {
    const secret = this.config.get<string>("CRON_SECRET")?.trim();
    if (!secret) throw new ServiceUnavailableException("Transfer schedule is not configured.");
    const expected = Buffer.from(`Bearer ${secret}`), received = Buffer.from(authorization ?? "");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) throw new UnauthorizedException();
    return this.transfers.executeDue();
  }
}
