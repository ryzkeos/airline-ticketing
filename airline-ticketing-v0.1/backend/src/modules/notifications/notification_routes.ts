import { Router } from "express";
import type { AppContext } from "../../core/app_context.js";

/** the logged in user's own notifications. mounted under /api/notifications. */
export function create_notification_router(context: AppContext): Router {
  const { db } = context;
  const router = Router();
  const user_id = (req: { user?: unknown }) => (req.user as { id: number }).id;

  router.get("/", (req, res) => {
    const rows = db.prepare("SELECT id, type, body, read, created_at FROM notification WHERE user_id = ? ORDER BY id DESC LIMIT 100").all(user_id(req)) as { read: number }[];
    res.json({ data: rows.map((row) => ({ ...row, read: row.read === 1 })) });
  });

  router.post("/read_all", (req, res) => {
    const result = db.prepare("UPDATE notification SET read = 1 WHERE user_id = ? AND read = 0").run(user_id(req));
    res.json({ data: { updated: result.changes } });
  });

  return router;
}
