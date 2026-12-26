export function createWorkspaceUserTracker() {
  let userId: string | null = null;

  return (nextUserId: string | null) => {
    const changed = userId !== nextUserId;
    userId = nextUserId;
    return changed;
  };
}
