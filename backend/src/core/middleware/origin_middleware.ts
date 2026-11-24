import type { RequestHandler } from "express";
import { forbidden_error } from "../errors/app_error.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * basic csrf guard for cookie sessions: a state changing request that carries
 * an origin header must come from the configured frontend origin.
 */
export function origin_middleware(allowed_origin: string): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.headers.origin;
    if (origin && origin !== allowed_origin) {
      return next(forbidden_error("request origin is not allowed"));
    }
    next();
  };
}
