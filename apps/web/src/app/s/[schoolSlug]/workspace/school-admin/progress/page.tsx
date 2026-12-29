import type { Metadata } from "next";
import { AdminProgressPage } from "@/features/schools/student-progress";

type Props = { params: Promise<{ schoolSlug: string }> };
export const metadata: Metadata = { title: "Student progress | SmartSchools" };
export const instant = false;

export default async function ProgressPage({ params }: Props) {
  const { schoolSlug } = await params;
  return <AdminProgressPage slug={schoolSlug} />;
}
