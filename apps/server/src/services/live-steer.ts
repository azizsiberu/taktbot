/** Text folded into a run that has not started executing yet. */
export function steerPromptAddition(text: string): string {
  return `\n\n[Mid-run steering from the user. Apply this now to the work already in progress. Do not start over and do not ignore it.]\n${text.trim()}`;
}

/** Prompt for the next turn after the current process is interrupted to take a follow-up. */
export function continuationPrompt(instructions: string[]): string {
  const lines = instructions
    .map((text) => text.trim())
    .filter((text) => text.length > 0)
    .map((text, index) => `${index + 1}. ${text}`)
    .join('\n');
  return [
    '[Mid-run steering] The user sent a follow-up while you were working.',
    'Apply it now to the same task. Do not start over and do not ignore it.',
    lines,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Short line shown in the running bubble so the follow-up is not a stuck Queued message. */
export function steerVisibleNote(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Applying your follow-up to the current run.';
  const snippet = clean.length > 140 ? `${clean.slice(0, 137)}…` : clean;
  return `Applying your follow-up: ${snippet}`;
}
