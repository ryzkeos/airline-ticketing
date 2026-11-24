import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { AppError, type ErrorBody } from "../errors/app_error.js";

export const not_found_middleware: RequestHandler = (_req, res) => {
  const body: ErrorBody = { error: { code: "not_found", message: "route not found" } };
  res.status(404).json(body);
};

export const error_middleware: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const body: ErrorBody = {
      error: {
        code: "validation_failed",
        message: "some fields are missing or invalid",
        details: err.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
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
      error: { code: "validation_failed", message: "request body is not valid json" },
    };
    res.status(400).json(body);
    return;
  }

  console.error(err);
  const body: ErrorBody = {
    error: { code: "internal_error", message: "something went wrong" },
  };
  res.status(500).json(body);
};
