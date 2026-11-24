import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError } from "../services/api_service";
import { auth_service, type SignupInput } from "../services/auth_service";
import type { User } from "../types/api_types";

type AuthStatus = "loading" | "ready" | "error";

interface AuthApi {
  status: AuthStatus;
  user: User | null;
  /** set when status is "error": the server could not be reached */
  error: ApiError | null;
  reload: () => void;
  login: (email: string, password: string) => Promise<User>;
  signup: (input: SignupInput) => Promise<User>;
  logout: () => Promise<void>;
  /** use after an api call that returns the changed user, such as a profile edit */
  set_user: (user: User) => void;
}

const AuthContext = createContext<AuthApi | null>(null);

/**
 * holds who is logged in. the user comes from the server and the cookie is httpOnly,
 * so nothing secret is kept in the browser. what this context says only decides what
 * to draw. the backend checks the session and the role on every request anyway.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, set_status] = useState<AuthStatus>("loading");
  const [user, set_user_state] = useState<User | null>(null);
  const [error, set_error] = useState<ApiError | null>(null);
  const [attempt, set_attempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    set_status("loading");
    auth_service
      .me()
      .then((me) => {
        if (cancelled) return;
        set_user_state(me);
        set_error(null);
        set_status("ready");
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.status === 401) {
          set_user_state(null);
          set_error(null);
          set_status("ready");
          return;
        }
        set_error(caught instanceof ApiError ? caught : new ApiError(0, "network_error", "Cannot Reach the Server."));
        set_status("error");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const reload = useCallback(() => set_attempt((value) => value + 1), []);

  const login = useCallback(async (email: string, password: string) => {
    const logged_in = await auth_service.login(email, password);
    set_user_state(logged_in);
    return logged_in;
  }, []);

  const signup = useCallback(async (input: SignupInput) => {
    const created = await auth_service.signup(input);
    set_user_state(created);
    return created;
  }, []);

  const logout = useCallback(async () => {
    try {
      await auth_service.logout();
    } finally {
      // even when the call fails, the screen must stop showing a logged in user
      set_user_state(null);
    }
  }, []);

  const api = useMemo<AuthApi>(
    () => ({ status, user, error, reload, login, signup, logout, set_user: set_user_state }),
    [status, user, error, reload, login, signup, logout],
  );
  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function use_auth(): AuthApi {
  const api = useContext(AuthContext);
  if (!api) throw new Error("use_auth must be used inside AuthProvider");
  return api;
}
