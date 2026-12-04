/** Returns true on desktop devices with a fine pointer (mouse/trackpad) rather than touch-primary screens. */
export function isDesktopPointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return (
    window.matchMedia('(pointer: fine)').matches &&
    !window.matchMedia('(pointer: coarse)').matches
  );
}

/**
 * Desktop (fine pointer): Enter sends, Shift+Enter inserts a newline.
 * Mobile / touch (coarse pointer): Enter inserts a newline; send via button or Ctrl/Cmd+Enter.
 * Never submits during IME composition.
 */
export function shouldSubmitFromEnter(opts: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  isComposing: boolean;
  altKey?: boolean;
  isDesktop?: boolean;
}): boolean {
  if (opts.isComposing) return false;
  if (opts.key !== 'Enter') return false;
  if (opts.shiftKey || opts.altKey) return false;
  if (opts.metaKey || opts.ctrlKey) return true;
  return opts.isDesktop === true;
}
