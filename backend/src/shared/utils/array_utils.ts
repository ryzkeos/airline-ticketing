/**
 * binary search helpers. every function expects the array to be sorted by the same
 * ordering that `compare` uses. `compare(item, target)` returns a negative number when
 * item sorts before target, zero when equal, positive when after.
 */

/** first index whose item is not before target. returns arr.length when none. */
export function lower_bound<T, K>(
  arr: readonly T[],
  target: K,
  compare: (item: T, target: K) => number,
  lo = 0,
  hi = arr.length,
): number {
  let low = lo;
  let high = hi;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (compare(arr[mid] as T, target) < 0) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** first index whose item is after target. returns arr.length when none. */
export function upper_bound<T, K>(
  arr: readonly T[],
  target: K,
  compare: (item: T, target: K) => number,
  lo = 0,
  hi = arr.length,
): number {
  let low = lo;
  let high = hi;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (compare(arr[mid] as T, target) <= 0) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** index of an item equal to target, or -1. */
export function binary_search<T, K>(
  arr: readonly T[],
  target: K,
  compare: (item: T, target: K) => number,
): number {
  const index = lower_bound(arr, target, compare);
  if (index < arr.length && compare(arr[index] as T, target) === 0) return index;
  return -1;
}
