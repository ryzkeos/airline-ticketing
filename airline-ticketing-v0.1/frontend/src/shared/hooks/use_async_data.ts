import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../../services/api_service";

interface AsyncState<T> {
  status: "loading" | "ready" | "error";
  data: T | null;
  error: ApiError | null;
}

/**
 * load data when a screen opens, and again when `deps` change or reload() is called.
 * old data stays in place while a reload runs, so the screen does not jump.
 * the screen decides what to draw: skeleton while data is null and loading, error state
 * with a retry when it failed, empty state when it is ready and has nothing.
 */
export function use_async_data<T>(loader: () => Promise<T>, deps: readonly unknown[] = []) {
  const [state, set_state] = useState<AsyncState<T>>({ status: "loading", data: null, error: null });
  const [attempt, set_attempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    set_state((current) => ({ ...current, status: "loading" }));
    loader()
      .then((data) => {
        if (!cancelled) set_state({ status: "ready", data, error: null });
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        const error = caught instanceof ApiError ? caught : new ApiError(0, "network_error", "Something Went Wrong. Please Try Again.");
        set_state((current) => ({ ...current, status: "error", error }));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, ...deps]);

  const reload = useCallback(() => set_attempt((value) => value + 1), []);
  return { ...state, reload };
}
