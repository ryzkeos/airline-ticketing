import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { title_case } from "../../shared/utils/text_utils.js";
import { AppError, type ErrorBody } from "../errors/app_error.js";

export const not_found_middleware: RequestHandler = (_req, res) => {
  const body: ErrorBody = { error: { code: "not_found", message: "Route Not Found" } };
  res.status(404).json(body);
};

export const error_middleware: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const body: ErrorBody = {
      error: {
        code: "validation_failed",
        message: "Some Fields Are Missing or Invalid",
        details: err.issues.map((issue) => ({
          field: issue.path.join("."),
          message: title_case(issue.message),
        })),
      },
    };
    res.status(400).json(body);
    return;
  }

  if (err instanceof AppError) {
    const body: ErrorBody = {
      error: { code: err.code, message: err.message, details: err.details },
    };
    res.status(err.status).json(body);
    return;
  }

  // malformed json from express.json()
  if (err && typeof err === "object" && "type" in err && err.type === "entity.parse.failed") {
    const body: ErrorBody = {
      error: { code: "validation_failed", message: "Request Body Is Not Valid Json" },
    };
    res.status(400).json(body);
    return;
  }

  // body too large, from express.json() or express.raw()
  if (err && typeof err === "object" && "type" in err && err.type === "entity.too.large") {
    const body: ErrorBody = { error: { code: "validation_failed", message: "The File Is Too Large, the Limit Is 2 MB" } };
    res.status(413).json(body);
    return;
  }

  console.error(err);
  const body: ErrorBody = {
    error: { code: "internal_error", message: "Something Went Wrong" },
  };
  res.status(500).json(body);
};
