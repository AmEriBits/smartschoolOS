import type { Metadata } from "next";
import { AdminAssessmentsPage } from "@/features/schools/assessment-workspaces";

type Props = { params: Promise<{ schoolSlug: string }> };
export const metadata: Metadata = { title: "Assessments & grading | SmartSchools" };
export const instant = false;

export default async function AssessmentsPage({ params }: Props) {
  const { schoolSlug } = await params;
  return <AdminAssessmentsPage slug={schoolSlug} />;
}
