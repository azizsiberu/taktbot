const BASE_TITLE = 'Takt';
let unreadCompletedCount = 0;
let listenersAttached = false;

function ensureResetListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  const resetBadge = () => {
    if (!document.hidden && unreadCompletedCount > 0) {
      unreadCompletedCount = 0;
      document.title = BASE_TITLE;
    }
  };

  document.addEventListener('visibilitychange', resetBadge);
  window.addEventListener('focus', resetBadge);
}

export function requestNotificationPermissionIfNeeded(): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'default') {
    void Notification.requestPermission().catch(() => {});
  }
}

export function notifyBackgroundCompletion(title: string, body: string): void {
  if (typeof window === 'undefined') return;
  ensureResetListeners();

  if (!document.hidden) return;

  unreadCompletedCount += 1;
  document.title = `(${unreadCompletedCount}) ${BASE_TITLE}`;

  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const n = new Notification(title, {
        body: body.slice(0, 140),
        icon: '/icon-192.png',
      });
      n.onclick = () => {
        window.focus();
        n.close();
      };
    } catch {
      // Ignore browser notification errors
    }
  }
}
