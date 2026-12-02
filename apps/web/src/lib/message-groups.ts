/** Where to show message text that never made it into a text segment. */
export function unsegmentedTextPlacement(
  hasTextSegment: boolean,
  hasTools: boolean,
  hasContent: boolean,
  isLive: boolean
): 'before' | 'after' | 'none' {
  if (!hasContent || hasTextSegment) return 'none';
  // A finished turn whose only segments are tools still owes the user the summary.
  if (!isLive && hasTools) return 'after';
  // While the turn is live, text in contentMd is the opening acknowledgement.
  return 'before';
}
