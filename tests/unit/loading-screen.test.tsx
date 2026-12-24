import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadingScreen } from "../../packages/ui/src/loading-screen";

describe("LoadingScreen", () => {
  it("renders its title and message accessibly", () => {
    const html = renderToStaticMarkup(
      <LoadingScreen title="Loading school setup" message="Checking access…" />,
    );

    expect(html).toContain('role="status"');
    expect(html).toContain("Loading school setup");
    expect(html).toContain("Checking access");
  });

  it("supports the compact full-screen variant", () => {
    const html = renderToStaticMarkup(
      <LoadingScreen compact title="Loading dashboard" />,
    );

    expect(html).toContain("ss-loading-compact");
  });
});
