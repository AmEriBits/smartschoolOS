"use client";

import { useCallback, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { createWorkspaceUserTracker } from "./workspace-user-tracker";

// Supabase may announce the same sign-in again when a tab becomes visible.
// Keep the latest session while letting views distinguish a change of user.
export function useWorkspaceSession() {
  const [session, setSessionState] = useState<Session | null>(null);
  const [trackUser] = useState(createWorkspaceUserTracker);
  const setSession = useCallback((next: Session | null) => {
    const changed = trackUser(next?.user.id ?? null);
    setSessionState(next);
    return changed;
  }, [trackUser]);
  return [session, setSession] as const;
}
