import type { RequestHandler } from "express";
import type { AppContext } from "../app_context.js";
import { find_active_session } from "../../modules/auth/session_service.js";
import type { PublicUser } from "../../modules/auth/user_repository.js";
import type { UserRole } from "../../shared/constants/domain.js";
import { forbidden_error, unauthenticated_error } from "../errors/app_error.js";
import { title_case } from "../../shared/utils/text_utils.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** set by load_session when the cookie holds a valid session */
      user?: PublicUser;
      session_id?: string;
    }
  }
}

/** read the session cookie and attach the user. does not reject anything by itself. */
export function load_session(context: AppContext): RequestHandler {
  return (req, _res, next) => {
    const token: unknown = req.cookies?.[context.env.COOKIE_NAME];
    if (typeof token === "string" && token.length > 0) {
      const active = find_active_session(context.db, token);
      if (active) {
        req.user = active.user;
        req.session_id = active.session_id;
      }
    }
    next();
  };
}

/** the roles are read from the database on every request, so a promotion or change applies at once. */
export const require_auth: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(unauthenticated_error());
  next();
};

export function require_role(role: UserRole): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(unauthenticated_error());
    if (req.user.role !== role) return next(forbidden_error(`This Action Needs the ${title_case(role)} Role`));
    next();
  };
}
