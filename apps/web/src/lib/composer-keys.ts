/** Enter inserts a newline on every device. Send is Ctrl/Cmd+Enter or the send button. */
export function shouldSubmitFromEnter(opts: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  isComposing: boolean;
  altKey?: boolean;
}): boolean {
  if (opts.isComposing) return false;
  if (opts.key !== 'Enter') return false;
  if (opts.shiftKey || opts.altKey) return false;
  return opts.metaKey || opts.ctrlKey;
}
