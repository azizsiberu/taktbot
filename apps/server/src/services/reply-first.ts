/**
 * One-line acknowledgement shown the moment a run starts, before the model
 * emits any text or tool call. The model is still asked to write its own plan.
 */
export function buildOpeningAck(requestText: string, sourceName?: string | null): string {
  const raw = requestText.trim();
  if (raw.startsWith('[Background Job Finished')) {
    return 'The background job finished — checking the result now.';
  }
  if (raw.startsWith('[Task ') && raw.includes('Report from')) {
    return 'The delegated task came back — summarizing the result now.';
  }

  const cleaned = raw
    .replace(/^(?:\[[^\]]+\]\s*)+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const snippet = cleaned.length > 90 ? `${cleaned.slice(0, 87)}…` : cleaned;
  const from = sourceName?.trim();
  if (from) {
    return snippet
      ? `On it — starting this task from ${from}: ${snippet}`
      : `On it — starting this task from ${from}.`;
  }
  if (!snippet) return 'On it — working on this now.';
  return `On it — ${snippet}`;
}
