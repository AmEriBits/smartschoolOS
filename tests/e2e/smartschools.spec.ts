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
  await page.goto("http://localhost:3003/schools/new", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Step 1 of 3")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("School details", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Verify & invite", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("Set up academics", { exact: false }).first()).toBeVisible();
});

test("school signup offers sign-in when the email may already have an account", async ({ page }) => {
  await page.route("**/auth/v1/signup*", async (route) => {
    const email = (route.request().postDataJSON() as { email: string }).email;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          id: "00000000-0000-4000-8000-000000000001",
          aud: "authenticated",
          role: "authenticated",
          email,
          created_at: new Date().toISOString(),
          identities: [],
        },
        session: null,
      }),
    });
  });

  await page.goto("http://localhost:3003/schools/new", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email address").fill("existing-operator@example.test");
  await page.getByLabel("Password").fill("Test-password-123!");
  await page.getByRole("button", { name: /Create account/ }).click();

  await expect(page.getByRole("heading", { name: "Sign in to continue." })).toBeVisible();
  await expect(page.getByText("An account may already exist")).toBeVisible();
  await expect(page.getByRole("button", { name: "Forgot your password?" })).toBeVisible();
});

test("verified signup callback shows success and returns to school application", async ({ page }) => {
  const userId = "00000000-0000-4000-8000-000000000002";
  const email = "verified-applicant@example.test";
  const confirmedAt = new Date().toISOString();
  await page.route("**/auth/v1/signup*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: "mock-access-token",
        refresh_token: "mock-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        user: {
          id: userId,
          aud: "authenticated",
          role: "authenticated",
          email,
          email_confirmed_at: confirmedAt,
          created_at: confirmedAt,
          app_metadata: { provider: "email", providers: ["email"] },
          user_metadata: {},
          identities: [{
            identity_id: userId,
            id: userId,
            user_id: userId,
            identity_data: { sub: userId, email },
            provider: "email",
            created_at: confirmedAt,
            updated_at: confirmedAt,
          }],
        },
      }),
    });
  });
  await page.route("**/api/school-applications/mine", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
  });

  await page.goto("http://localhost:3003/schools/new", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill("Test-password-123!");
  await page.getByRole("button", { name: /Create account/ }).click();
  await expect(page.getByText("Tell us about your organisation and school.")).toBeVisible();

  await page.goto("http://localhost:3003/schools/new?email_verified=1", {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator(".onboarding-toast")).toContainText("Your email has been verified");
  await expect(page.getByText("Tell us about your organisation and school.")).toBeVisible();
  await expect(page).toHaveURL("http://localhost:3003/schools/new");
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
