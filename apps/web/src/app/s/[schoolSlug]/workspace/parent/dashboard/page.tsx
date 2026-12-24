import type { Metadata } from "next";
import { ParentWorkspace } from "@/features/schools/parent-workspace";

type Props = { params: Promise<{ schoolSlug: string }> };

export const instant = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { schoolSlug } = await params;
  return { title: `Parent workspace | ${schoolSlug} | SmartSchools` };
}

export default async function ParentWorkspacePage({ params }: Props) {
  const { schoolSlug } = await params;
  return <ParentWorkspace schoolSlug={schoolSlug} />;
}
