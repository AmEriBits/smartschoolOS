import { smartSchoolsHomeUrl } from "../lib/smartschools-home";
import type { Metadata } from "next";
import { HomeNavigationGuard } from "@smartschools/ui/home-navigation-guard";
import { DeploymentUpdateToast } from "@smartschools/ui/deployment-update-toast";
import "@smartschools/ui/styles.css";
import { ThemeScript } from "@smartschools/ui/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  title: "Platform Console | SmartSchools",
  description: "SmartSchools tenant provisioning and platform operations.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><ThemeScript /></head>
      <body>
        <HomeNavigationGuard homeUrl={smartSchoolsHomeUrl} />
        <DeploymentUpdateToast initialVersion={process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local"} />
        {children}
      </body>
    </html>
  );
}
