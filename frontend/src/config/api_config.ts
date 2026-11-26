// by default the dev server forwards /api to the backend, so the page and the api share one origin.
// to call a backend on another address directly, set VITE_API_URL, for example http://192.168.1.10:4002/api
export const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "/api";
