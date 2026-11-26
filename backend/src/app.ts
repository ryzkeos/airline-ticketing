import cookie_parser from "cookie-parser";
import express, { type Express } from "express";
import helmet from "helmet";
import type { AppContext } from "./core/app_context.js";
import { error_middleware, not_found_middleware } from "./core/middleware/error_middleware.js";
import { load_session, require_auth, require_role } from "./core/middleware/auth_middleware.js";
import { cors_middleware, origin_middleware } from "./core/middleware/origin_middleware.js";
import { create_admin_ops_router } from "./modules/admin_ops/admin_ops_routes.js";
import { create_admin_pricing_settings_router } from "./modules/pricing_settings/pricing_settings_routes.js";
import { create_notification_router } from "./modules/notifications/notification_routes.js";
import { create_booking_router } from "./modules/bookings/booking_routes.js";
import { create_flight_search_router } from "./modules/flights/flight_search_routes.js";
import { create_admin_flight_router } from "./modules/flights/flight_routes.js";
import { create_admin_aircraft_router } from "./modules/aircraft/aircraft_routes.js";
import { create_admin_airport_router, create_airport_read_router } from "./modules/airports/airport_routes.js";
import { create_admin_user_router } from "./modules/auth/admin_user_routes.js";
import { create_auth_router } from "./modules/auth/auth_routes.js";
import { create_password_reset_router } from "./modules/auth/password_reset_routes.js";

export type { AppContext } from "./core/app_context.js";

export function create_app(context: AppContext): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  const production = process.env.NODE_ENV === "production";
  app.use(cors_middleware(context.env.FRONTEND_ORIGIN, production));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookie_parser());
  app.use(origin_middleware(context.env.FRONTEND_ORIGIN, production));
  app.use(load_session(context));

  // public routes
  app.get("/api/health", (_req, res) => {
    res.json({ data: { status: "ok" } });
  });
  // signup, login and features are public. every other auth route checks the session itself.
  app.use("/api/auth/password_reset", create_password_reset_router(context));
  app.use("/api/auth", create_auth_router(context));

  // every admin route needs the admin role. later phases mount their routers below this line.
  app.use("/api/admin", require_role("admin"));
  app.use("/api/admin", create_admin_user_router(context));
  app.use("/api/admin", create_admin_airport_router(context));
  app.use("/api/admin", create_admin_aircraft_router(context));
  app.use("/api/admin", create_admin_flight_router(context));
  app.use("/api/admin", create_admin_pricing_settings_router(context));
  app.use("/api/admin", create_admin_ops_router(context));

  // any other /api route needs a logged in user until it says otherwise.
  app.use("/api", require_auth);
  app.use("/api/airports", create_airport_read_router(context));
  app.use("/api/flights", create_flight_search_router(context));
  app.use("/api/bookings", create_booking_router(context));
  app.use("/api/notifications", create_notification_router(context));

  app.use(not_found_middleware);
  app.use(error_middleware);
  return app;
}
