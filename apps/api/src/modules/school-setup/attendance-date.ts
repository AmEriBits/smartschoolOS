import { BadRequestException } from "@nestjs/common";
export function attendanceDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException("Use a date in YYYY-MM-DD format.");
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException("Invalid attendance date.");
  }
  return date;
}

