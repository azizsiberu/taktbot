/** Auto-scroll only when the reader is already this close to the bottom. */
export const NEAR_BOTTOM_PX = 96;

export function isNearBottom(distanceFromBottom: number, threshold = NEAR_BOTTOM_PX): boolean {
  return distanceFromBottom <= threshold;
}

export function distanceFromBottom(scrollHeight: number, scrollTop: number, clientHeight: number): number {
  return scrollHeight - scrollTop - clientHeight;
}
