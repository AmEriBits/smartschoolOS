import type { Metadata } from "next";
import { AdminFeesPage } from "@/features/schools/fees-workspaces";

type Props = { params: Promise<{ schoolSlug: string }> };
export const metadata: Metadata = { title: "Fees & payments | SmartSchools" };
export const instant = false;

export default async function FeesPage({ params }: Props) {
  const { schoolSlug } = await params;
  return <AdminFeesPage slug={schoolSlug} />;
}
