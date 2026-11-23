import { useEffect, useState } from "react";

/** the value, but only after it stopped changing for `delay_ms`. for live previews and searches. */
export function use_debounced_value<T>(value: T, delay_ms: number): T {
  const [debounced, set_debounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => set_debounced(value), delay_ms);
    return () => clearTimeout(timer);
  }, [value, delay_ms]);
  return debounced;
}
