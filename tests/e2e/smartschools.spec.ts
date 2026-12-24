import { expect, test } from "@playwright/test";

test("console signed-out state is usable", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await expect(page.getByRole("heading", { name: "Sign in to continue" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in securely" })).toBeVisible();

  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});

test("onboarding progress explains the current step", async ({ page }) => {
  await page.goto("http://localhost:3003/schools/new");
  await expect(page.getByText("Step 1 of 3")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("School details", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Verify & invite", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Set up academics", { exact: false }).first()).toBeVisible();
});

test("organisation workspace gates school details behind sign-in", async ({ page }) => {
  await page.goto("http://localhost:3003/organisations/northstar-learning-group");
  await expect(page.getByRole("heading", { name: "Schools in your organisation." })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Sign in to view this organisation." })).toBeVisible();

  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});
