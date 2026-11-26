import type { RequestHandler } from "express";
import { forbidden_error } from "../errors/app_error.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** localhost, loopback, .local names and private network addresses (10.x, 172.16 to 31.x, 192.168.x) */
function is_local_network_host(hostname: string): boolean {
  if (hostname === "localhost" || hostname.endsWith(".local") || hostname === "[::1]") return true;
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * decides if a browser origin may talk to this server:
 * - it is in the configured list (comma separated), or the list has * (any origin)
 * - it runs on the same host name as the request was sent to, so opening the app by machine
 *   address from another device works (the server listens on all interfaces)
 * - outside production, it is on localhost or a private network address
 */
export function is_origin_allowed(origin: string, allowed_origins: string, host: string | undefined, production: boolean): boolean {
  const allowed = allowed_origins.split(",").map((item) => item.trim()).filter(Boolean);
  if (allowed.includes("*") || allowed.includes(origin)) return true;
  try {
    const url = new URL(origin);
    if (url.host === host) return true;
    if (host && url.hostname === host.replace(/:\d+$/, "")) return true;
    if (!production && is_local_network_host(url.hostname)) return true;
  } catch {
    // an origin that is not a url is refused
  }
  return false;
}

/**
 * cors headers so a frontend on another device or port can call the api with its session cookie.
 * only allowed origins get the headers, and preflight requests are answered here.
 */
export function cors_middleware(allowed_origins: string, production: boolean): RequestHandler {
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && is_origin_allowed(origin, allowed_origins, req.headers.host, production)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.append("Vary", "Origin");
      if (req.method === "OPTIONS") {
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", req.headers["access-control-request-headers"] ?? "Content-Type");
        res.setHeader("Access-Control-Max-Age", "600");
        res.status(204).end();
        return;
      }
    }
    next();
  };
}

/**
 * basic csrf guard for cookie sessions: a state changing request that carries an origin header
 * must come from an allowed origin (see is_origin_allowed).
 */
export function origin_middleware(allowed_origins: string, production = false): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.headers.origin;
    if (!origin || is_origin_allowed(origin, allowed_origins, req.headers.host, production)) return next();
    return next(forbidden_error("Request Origin Is Not Allowed"));
  };
}
