import { Router } from "express";
import { z } from "zod";
import type { AppContext } from "../../core/app_context.js";
import { cancel_tickets, check_in, preview_cancel } from "../cancellations/cancellation_service.js";
import { create_booking_schema, pay_schema, quote_schema } from "./booking_schemas.js";
import { create_held_booking, get_booking_detail, list_bookings, pay_booking, quote_trip, throw_if_unpaid } from "./booking_service.js";

const id_param = z.object({ id: z.coerce.number().int().positive() });

/** every route is for the logged in user and only ever sees their own bookings. mounted under /api/bookings. */
export function create_booking_router(context: AppContext): Router {
  const { db } = context;
  const router = Router();
  const user_id = (req: { user?: unknown }) => (req.user as { id: number }).id;

  // the price for chosen seats and passenger types. changes nothing.
  router.post("/quote", (req, res) => {
    const input = quote_schema.parse(req.body);
    const trip_type = input.legs.length === 2 ? "round_trip" : "one_way";
    const { plans: _plans, promo_id: _promo_id, ...quote } = quote_trip(db, {
      legs: input.legs,
      types: input.passengers.map((person) => person.passenger_type),
      promo_code: input.promo_code,
      user_id: user_id(req),
      trip_type,
    });
    res.json({ data: quote });
  });

  router.post("/", (req, res) => {
    const input = create_booking_schema.parse(req.body);
    const owner = user_id(req);
    const { booking_id, pnr } = create_held_booking(db, owner, input);
    throw_if_unpaid(pay_booking(db, owner, booking_id, input.payment), booking_id, pnr);
    res.status(201).json({ data: get_booking_detail(db, booking_id, owner) });
  });

  // try the payment again for a booking whose payment was declined
  router.post("/:id/pay", (req, res) => {
    const { id } = id_param.parse(req.params);
    const { payment } = pay_schema.parse(req.body);
    const owner = user_id(req);
    const booking = get_booking_detail(db, id, owner);
    throw_if_unpaid(pay_booking(db, owner, id, payment), id, booking.pnr);
    res.json({ data: get_booking_detail(db, id, owner) });
  });

  const cancel_body = z.object({ ticket_ids: z.array(z.number().int().positive()).max(18).optional() });

  // what a cancel would refund, so the user can decide first
  router.post("/:id/cancel_preview", (req, res) => {
    const { id } = id_param.parse(req.params);
    const { ticket_ids } = cancel_body.parse(req.body ?? {});
    res.json({ data: preview_cancel(db, user_id(req), id, ticket_ids) });
  });

  router.post("/:id/cancel", (req, res) => {
    const { id } = id_param.parse(req.params);
    const { ticket_ids } = cancel_body.parse(req.body ?? {});
    const owner = user_id(req);
    const result = cancel_tickets(db, owner, id, ticket_ids);
    res.json({ data: { ...result, booking: get_booking_detail(db, id, owner) } });
  });

  router.post("/:id/check_in", (req, res) => {
    const { id } = id_param.parse(req.params);
    const { flight_id } = z.object({ flight_id: z.number().int().positive() }).parse(req.body);
    const owner = user_id(req);
    check_in(db, owner, id, flight_id);
    res.json({ data: get_booking_detail(db, id, owner) });
  });

  router.get("/", (req, res) => {
    res.json({ data: list_bookings(db, user_id(req)) });
  });

  router.get("/:id", (req, res) => {
    const { id } = id_param.parse(req.params);
    res.json({ data: get_booking_detail(db, id, user_id(req)) });
  });

  return router;
}
