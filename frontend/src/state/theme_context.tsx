import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type Theme = "light" | "dark";

interface ThemeApi {
  theme: Theme;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeApi | null>(null);

function current_theme(): Theme {
  // index.html sets data-theme before the first paint. dark is the default.
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, set_theme] = useState<Theme>(current_theme);

  const toggle = useCallback(() => {
    set_theme((previous) => {
      const next: Theme = previous === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("theme", next);
      } catch {
        // storage can be blocked. the theme still changes for this visit.
      }
      return next;
    });
  }, []);

  const api = useMemo(() => ({ theme, toggle }), [theme, toggle]);
  return <ThemeContext.Provider value={api}>{children}</ThemeContext.Provider>;
}

export function use_theme(): ThemeApi {
  const api = useContext(ThemeContext);
  if (!api) throw new Error("use_theme must be used inside ThemeProvider");
  return api;
}
