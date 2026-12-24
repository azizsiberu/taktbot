import { useEffect, useState } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'dark' | 'light';

const STORAGE_KEY = 'takt.theme';
const THEME_CHANGE_EVENT = 'takt:theme-change';

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function getStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // Ignore storage errors in restricted environments
  }
  return 'system';
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return mode === 'system' ? getSystemTheme() : mode;
}

export function applyTheme(mode: ThemeMode): ResolvedTheme {
  const resolved = resolveTheme(mode);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.classList.toggle('dark', resolved === 'dark');
    root.classList.toggle('light', resolved === 'light');
    root.style.colorScheme = resolved;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolved === 'dark' ? '#0A0A0A' : '#FFFFFF');
    }
  }
  return resolved;
}

export function setThemeMode(mode: ThemeMode): ResolvedTheme {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }
  const resolved = applyTheme(mode);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { mode, resolved } }));
  }
  return resolved;
}

export function getCurrentResolvedTheme(): ResolvedTheme {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light') {
    return 'light';
  }
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
    return 'dark';
  }
  return resolveTheme(getStoredThemeMode());
}

export function useTheme(): {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  setMode: (next: ThemeMode) => void;
} {
  const [mode, setModeState] = useState<ThemeMode>(() => getStoredThemeMode());
  const [resolved, setResolved] = useState<ResolvedTheme>(() => applyTheme(getStoredThemeMode()));

  useEffect(() => {
    const sync = () => {
      const currentMode = getStoredThemeMode();
      setModeState(currentMode);
      setResolved(applyTheme(currentMode));
    };

    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onMediaChange = () => {
      if (getStoredThemeMode() === 'system') {
        setResolved(applyTheme('system'));
      }
    };

    window.addEventListener(THEME_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    media?.addEventListener?.('change', onMediaChange);

    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
      media?.removeEventListener?.('change', onMediaChange);
    };
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    setResolved(setThemeMode(next));
  };

  return { mode, resolved, setMode };
}

export type ChatAccentMode = 'takt' | 'bot';

const ACCENT_STORAGE_KEY = 'takt.chatAccent';
const ACCENT_CHANGE_EVENT = 'takt:chat-accent-change';

export function getStoredChatAccent(): ChatAccentMode {
  if (typeof window === 'undefined') return 'takt';
  try {
    const raw = window.localStorage.getItem(ACCENT_STORAGE_KEY);
    if (raw === 'bot' || raw === 'takt') return raw;
  } catch {
    // Ignore storage errors
  }
  return 'takt';
}

export function setChatAccentMode(mode: ChatAccentMode): ChatAccentMode {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ACCENT_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(ACCENT_CHANGE_EVENT, { detail: { mode } }));
  }
  return mode;
}

export function useChatAccent(): {
  chatAccent: ChatAccentMode;
  setChatAccent: (next: ChatAccentMode) => void;
} {
  const [chatAccent, setState] = useState<ChatAccentMode>(() => getStoredChatAccent());

  useEffect(() => {
    const sync = () => setState(getStoredChatAccent());
    window.addEventListener(ACCENT_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(ACCENT_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setChatAccent = (next: ChatAccentMode) => {
    setState(setChatAccentMode(next));
  };

  return { chatAccent, setChatAccent };
}
