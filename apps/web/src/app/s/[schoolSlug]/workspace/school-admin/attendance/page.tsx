import type { Metadata } from "next";
import { AdminAttendance } from "@/features/schools/attendance-workspace";

type Props = { params: Promise<{ schoolSlug: string }> };
export const metadata: Metadata = { title: "Attendance | SmartSchools" };
export const instant = false;

export default async function AttendancePage({ params }: Props) {
  const { schoolSlug } = await params;
  return <AdminAttendance slug={schoolSlug} />;
}
