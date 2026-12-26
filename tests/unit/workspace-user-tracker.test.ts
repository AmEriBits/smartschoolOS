import { describe, expect, it } from "vitest";
import { createWorkspaceUserTracker } from "../../apps/web/src/lib/workspace-user-tracker";

describe("workspace user tracking", () => {
  it("keeps the current view when the same user returns to the tab", () => {
    const trackUser = createWorkspaceUserTracker();
    expect(trackUser("user-a")).toBe(true);
    expect(trackUser("user-a")).toBe(false);
    expect(trackUser("user-a")).toBe(false);
  });

  it("detects sign-out and a different user", () => {
    const trackUser = createWorkspaceUserTracker();
    expect(trackUser(null)).toBe(false);
    expect(trackUser("user-a")).toBe(true);
    expect(trackUser("user-b")).toBe(true);
    expect(trackUser(null)).toBe(true);
    expect(trackUser("user-b")).toBe(true);
  });
});
