export interface TaktNav {
  roomId: string | null;
  overlays: string[];
}

export type HistoryPlan =
  | { type: 'none' }
  | { type: 'replace'; nav: TaktNav }
  | { type: 'push'; nav: TaktNav }
  | { type: 'back'; steps: number }
  | { type: 'seed-parent'; parent: TaktNav; child: TaktNav };

export function parseRoomFromUrl(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href, 'http://localhost');
  } catch {
    return null;
  }
  const hash = url.hash.match(/^#\/room\/([^/?#]+)/);
  if (hash?.[1]) {
    try {
      return decodeURIComponent(hash[1]);
    } catch {
      return hash[1];
    }
  }
  const queryRoom = url.searchParams.get('room')?.trim();
  return queryRoom ? queryRoom : null;
}

export function roomHref(currentHref: string, roomId: string | null): string {
  let url: URL;
  try {
    url = new URL(currentHref, 'http://localhost');
  } catch {
    return roomId ? `#/room/${encodeURIComponent(roomId)}` : '';
  }
  url.searchParams.delete('room');
  url.hash = roomId ? `#/room/${encodeURIComponent(roomId)}` : '';
  return `${url.pathname}${url.search}${url.hash}`;
}

export function readTaktNav(state: unknown): TaktNav | null {
  if (!state || typeof state !== 'object') return null;
  const takt = (state as { takt?: unknown }).takt;
  if (!takt || typeof takt !== 'object') return null;
  const roomId = (takt as { roomId?: unknown }).roomId;
  const overlays = (takt as { overlays?: unknown }).overlays;
  return {
    roomId: typeof roomId === 'string' && roomId.trim() ? roomId : null,
    overlays: Array.isArray(overlays)
      ? overlays.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [],
  };
}

/** Keep overlays in the order they were opened, then append any newly opened id. */
export function orderOverlays(previous: string[], openIds: string[]): string[] {
  const open = new Set(openIds);
  const kept = previous.filter((id) => open.has(id));
  for (const id of openIds) {
    if (!kept.includes(id)) kept.push(id);
  }
  return kept;
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

function isPrefix(shorter: string[], longer: string[]): boolean {
  return shorter.length <= longer.length && shorter.every((item, index) => item === longer[index]);
}

/**
 * Decide the next History API call from the UI the user sees versus the current entry.
 * Overlay order is the order they were opened. Back closes only the top one.
 */
export function planHistory(opts: {
  bootstrapped: boolean;
  history: TaktNav | null;
  desired: TaktNav;
  parentRoomId: string | null;
  applyingPop: boolean;
}): HistoryPlan {
  if (opts.applyingPop) return { type: 'none' };

  if (!opts.bootstrapped) {
    if (
      opts.parentRoomId &&
      opts.desired.roomId &&
      opts.desired.roomId !== opts.parentRoomId
    ) {
      return {
        type: 'seed-parent',
        parent: { roomId: opts.parentRoomId, overlays: [] },
        child: { roomId: opts.desired.roomId, overlays: opts.desired.overlays },
      };
    }
    return { type: 'replace', nav: opts.desired };
  }

  const history = opts.history ?? { roomId: null, overlays: [] };
  if (history.roomId === opts.desired.roomId && sameList(history.overlays, opts.desired.overlays)) {
    return { type: 'none' };
  }
  if (history.roomId !== opts.desired.roomId) {
    return { type: 'push', nav: opts.desired };
  }
  if (
    history.overlays.length > opts.desired.overlays.length &&
    isPrefix(opts.desired.overlays, history.overlays)
  ) {
    return { type: 'back', steps: history.overlays.length - opts.desired.overlays.length };
  }
  if (
    opts.desired.overlays.length === history.overlays.length + 1 &&
    isPrefix(history.overlays, opts.desired.overlays)
  ) {
    return { type: 'push', nav: opts.desired };
  }
  return { type: 'replace', nav: opts.desired };
}
