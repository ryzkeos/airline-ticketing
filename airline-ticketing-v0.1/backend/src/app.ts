import cookie_parser from "cookie-parser";
import express, { type Express } from "express";
import helmet from "helmet";
import type { Database } from "better-sqlite3";
import type { Environment } from "./config/environment.js";
import { error_middleware, not_found_middleware } from "./core/middleware/error_middleware.js";
import { origin_middleware } from "./core/middleware/origin_middleware.js";

export interface AppContext {
  db: Database;
  env: Environment;
}

export function create_app(context: AppContext): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "100kb" }));
  app.use(cookie_parser());
  app.use(origin_middleware(context.env.FRONTEND_ORIGIN));

  app.get("/api/health", (_req, res) => {
    res.json({ data: { status: "ok" } });
  });

  app.use(not_found_middleware);
  app.use(error_middleware);
  return app;
}
