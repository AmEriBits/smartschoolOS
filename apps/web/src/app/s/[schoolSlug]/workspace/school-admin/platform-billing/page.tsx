import type { Metadata } from "next";
import { SchoolPlatformBilling } from "@/features/schools/platform-billing";

type Props = { params: Promise<{ schoolSlug: string }> };
export const metadata: Metadata = { title: "SmartSchools subscription | School admin" };
export const instant = false;

export default async function PlatformBillingPage({ params }: Props) {
  const { schoolSlug } = await params;
  return <SchoolPlatformBilling slug={schoolSlug} />;
}
