import { expect, test, type Page } from "@playwright/test";

async function mockVerifiedSignup(page: Page, email: string, userId: string) {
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
}

test("console signed-out state is usable", async ({ page }) => {
  await page.goto("http://localhost:3002");
  await expect(page.getByRole("heading", { name: "Sign in to continue" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in securely" })).toBeVisible();

  const password = page.locator('input[autocomplete="current-password"]');
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");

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

test("school directory headline types through school community terms", async ({ page }) => {
  await page.goto("http://localhost:3003/schools", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Find your school community" })).toBeVisible();
  await expect(page.locator(".school-entry-highlight")).toHaveText("community");
  await expect(page.locator(".school-entry-highlight")).toHaveText("family", { timeout: 10_000 });

  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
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
  await page.getByLabel("Password", { exact: true }).fill("Test-password-123!");
  await page.getByRole("button", { name: /Create account/ }).click();

  await expect(page.getByRole("heading", { name: "Sign in to continue." })).toBeVisible();
  await expect(page.getByText("An account may already exist")).toBeVisible();
  await expect(page.getByRole("button", { name: "Forgot your password?" })).toBeVisible();
});

test("verified signup callback shows success and returns to school application", async ({ page }) => {
  const userId = "00000000-0000-4000-8000-000000000002";
  const email = "verified-applicant@example.test";
  await mockVerifiedSignup(page, email, userId);
  await page.route("**/api/school-applications/mine", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
  });

  await page.goto("http://localhost:3003/schools/new", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Test-password-123!");
  await page.getByRole("button", { name: /Create account/ }).click();
  await expect(page.getByText("Tell us about your organisation and school.")).toBeVisible();

  const schoolType = page.getByRole("combobox").first();
  await schoolType.click();
  await page.getByRole("option", { name: "Other" }).click();
  await expect(page.getByLabel("Please specify the school type")).toBeVisible();
  await expect(page.getByLabel("Please specify the school type")).toHaveAttribute("required", "");

  const verificationPage = await page.context().newPage();
  await verificationPage.goto("http://localhost:3003/schools/new?email_verified=1", {
    waitUntil: "domcontentloaded",
  });
  await expect(verificationPage.locator(".onboarding-toast")).toContainText("Your email has been verified");
  await expect(page.locator(".onboarding-toast")).toContainText("verified in another tab");
  await expect(page.getByText("Tell us about your organisation and school.")).toBeVisible();
  await expect(page).toHaveURL("http://localhost:3003/schools/new");

  await verificationPage.goto(
    "http://localhost:3003/schools/new?error=access_denied&error_code=otp_expired",
    { waitUntil: "domcontentloaded" },
  );
  await expect(verificationPage.locator(".onboarding-toast")).toContainText("Your email is verified");
  await expect(verificationPage).toHaveURL("http://localhost:3003/schools/new");
});

test("saved application status stays gated until the application finishes loading", async ({ page }) => {
  const userId = "00000000-0000-4000-8000-000000000004";
  const email = "review-applicant@example.test";
  await mockVerifiedSignup(page, email, userId);
  await page.route("**/api/school-applications/mine", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "application-1",
        status: "PENDING_REVIEW",
        organisationName: "Northstar Learning",
        schoolName: "Northstar Academy",
        firstCampusName: "Main Campus",
        schoolAddress: "1 Learning Way",
        location: "Lagos",
        schoolType: "Secondary school",
        ownershipType: "Private",
        administratorEmail: email,
        contactName: "School Representative",
        contactPhone: "+2348000000000",
        registrationNumber: null,
        officialDomain: null,
        rejectionReason: null,
        expiresAt: null,
      }),
    });
  });

  await page.goto("http://localhost:3003/schools/new", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Test-password-123!");
  await page.getByRole("button", { name: /Create account/ }).click();

  await expect(page.getByText("Loading your application")).toBeVisible();
  await expect(page.getByText("Tell us about your organisation and school.")).not.toBeVisible();
  await expect(page.getByRole("heading", { name: "Your application is in review." })).toBeVisible();
});

test("expired verification callback explains the problem and offers a resend action when signed in", async ({ page }) => {
  const userId = "00000000-0000-4000-8000-000000000003";
  const email = "unverified-applicant@example.test";
  await page.route("**/auth/v1/signup*", async (route) => {
    const now = new Date().toISOString();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: "mock-unverified-access-token",
        refresh_token: "mock-unverified-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        user: {
          id: userId,
          aud: "authenticated",
          role: "authenticated",
          email,
          email_confirmed_at: null,
          created_at: now,
          app_metadata: { provider: "email", providers: ["email"] },
          user_metadata: {},
          identities: [{
            identity_id: userId,
            id: userId,
            user_id: userId,
            identity_data: { sub: userId, email },
            provider: "email",
            created_at: now,
            updated_at: now,
          }],
        },
      }),
    });
  });
  await page.route("**/api/school-applications/mine", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
  });
  await page.route("**/auth/v1/resend*", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ email, type: "signup" });
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.goto("http://localhost:3003/schools/new", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Test-password-123!");
  await page.getByRole("button", { name: /Create account/ }).click();
  await expect(page.getByRole("button", { name: "Resend verification email" })).toBeVisible();

  await page.goto(
    "http://localhost:3003/schools/new?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
    { waitUntil: "domcontentloaded" },
  );
  await expect(page.locator(".onboarding-toast")).toContainText("verification link has expired");
  await expect(page.getByRole("button", { name: "Resend verification email" })).toBeVisible();
  await expect(page).toHaveURL("http://localhost:3003/schools/new");
  await page.getByRole("button", { name: "Resend verification email" }).click();
  await expect(page.getByText("A new verification email has been sent. Open the latest email link to verify your address.")).toBeVisible();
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
