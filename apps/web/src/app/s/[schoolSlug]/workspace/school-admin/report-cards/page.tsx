import type { Metadata } from "next";
import { AdminReportCardsPage } from "@/features/schools/report-cards";

type Props = { params: Promise<{ schoolSlug: string }> };
export const metadata: Metadata = { title: "Report cards | SmartSchools" };
export const instant = false;

export default async function ReportCardsPage({ params }: Props) {
  const { schoolSlug } = await params;
  return <AdminReportCardsPage slug={schoolSlug} />;
}
