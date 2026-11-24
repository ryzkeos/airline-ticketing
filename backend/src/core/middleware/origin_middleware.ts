import type { RequestHandler } from "express";
import { forbidden_error } from "../errors/app_error.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * basic csrf guard for cookie sessions: a state changing request that carries an origin header
 * must come from a configured frontend origin (comma separated list), or from the same host that
 * the request was sent to. the same host rule lets the app work when it is opened by machine
 * address or name, because the server listens on all interfaces.
 */
export function origin_middleware(allowed_origins: string): RequestHandler {
  const allowed = allowed_origins.split(",").map((item) => item.trim()).filter(Boolean);
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.headers.origin;
    if (!origin || allowed.includes(origin)) return next();
    try {
      if (new URL(origin).host === req.headers.host) return next();
    } catch {
      // an origin that is not a url is refused below
    }
    return next(forbidden_error("Request Origin Is Not Allowed"));
  };
}
