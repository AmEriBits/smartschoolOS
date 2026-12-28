import type { Metadata } from "next";
import { AdminTimetable } from "@/features/schools/timetable-workspace";

export const metadata: Metadata = { title: "Timetable studio | SmartSchools" };
export const instant = false;
export default async function TimetablePage({ params }: { params: Promise<{ schoolSlug: string }> }) {
  const { schoolSlug } = await params;
  return <AdminTimetable slug={schoolSlug} />;
}
