import type { Metadata } from "next";
import { AdminCurriculum } from "@/features/schools/curriculum-workspace";
export const metadata: Metadata = { title: "Curriculum library | SmartSchools" };
export const instant = false;
export default async function CurriculumPage({ params }: { params: Promise<{ schoolSlug: string }> }) {
  const { schoolSlug } = await params;
  return <AdminCurriculum slug={schoolSlug} />;
}
