export interface DelegationThreadCandidate {
  id: string;
  title: string;
  parentRoomId: string | null;
  updatedAt: string;
  /** Stable project label stored beside the thread. Null for older threads. */
  projectKey: string | null;
}

export function normalizeProjectKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
}

export interface DelegationThreadChoice {
  /** Existing thread to continue. Null means create a new one. */
  reuseId: string | null;
  projectKey: string | null;
  /** Stamp this project onto the reused thread when it did not have one yet. */
  adoptProject: boolean;
}

/**
 * Continue the same specialist thread for the same project.
 * A new thread is created only for a different project, an explicit request, or the first task.
 */
export function selectDelegationThread(opts: {
  threads: DelegationThreadCandidate[];
  threadId?: string | null;
  project?: string | null;
  newThread?: boolean;
}): DelegationThreadChoice {
  const projectKey = opts.project?.trim() ? normalizeProjectKey(opts.project) : null;
  const threads = [...opts.threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const requestedId = opts.threadId?.trim();
  if (requestedId) {
    const match = threads.find((thread) => thread.id === requestedId);
    if (!match) {
      throw new Error('Task thread was not found for this bot');
    }
    return {
      reuseId: match.id,
      projectKey: projectKey ?? match.projectKey,
      adoptProject: Boolean(projectKey && !match.projectKey),
    };
  }

  if (opts.newThread) {
    return { reuseId: null, projectKey, adoptProject: false };
  }

  if (projectKey) {
    const named = threads.find(
      (thread) =>
        thread.projectKey === projectKey || normalizeProjectKey(thread.title) === projectKey
    );
    if (named) {
      return { reuseId: named.id, projectKey, adoptProject: !named.projectKey };
    }
    const latest = threads[0];
    if (latest && !latest.projectKey) {
      return { reuseId: latest.id, projectKey, adoptProject: true };
    }
    return { reuseId: null, projectKey, adoptProject: false };
  }

  const latest = threads[0];
  return { reuseId: latest?.id ?? null, projectKey: latest?.projectKey ?? null, adoptProject: false };
}
