import {
  AMOUNT_TYPES,
  BOOKING_STATUSES,
  FLIGHT_STATUSES,
  GENDERS,
  ID_TYPES,
  PASSENGER_TYPES,
  PAYMENT_STATUSES,
  SEAT_CLASSES,
  SEAT_EXTRA_TYPES,
  SEAT_STATES,
  TAX_FEE_APPLIES_TO,
  TAX_FEE_CATEGORIES,
  TICKET_STATUSES,
  TRIP_TYPES,
  USER_ROLES,
} from "../../shared/constants/domain.js";

const list = (values: readonly string[]) => values.map((value) => `'${value}'`).join(", ");

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * conventions
 * - every timestamp is an iso 8601 utc string, so text order equals time order.
 * - every money column holds integer minor units (cents). 12.50 is stored as 1250.
 * - columns marked "extra" are not in the original data model list but are needed
 *   to make a rule work. see the notes in the readme.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS user (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name    TEXT NOT NULL,
  last_name     TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone         TEXT NOT NULL,
  address       TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN (${list(USER_ROLES)})),
  created_at    TEXT NOT NULL DEFAULT (${NOW})
);

-- extra: one profile picture per user, kept as the image bytes. only png, jpeg and webp are stored.
CREATE TABLE IF NOT EXISTS user_avatar (
  user_id    INTEGER PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  mime       TEXT NOT NULL CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
  data       BLOB NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (${NOW})
);

-- extra: server side cookie sessions. the cookie holds a random token, this table holds its hash.
CREATE TABLE IF NOT EXISTS session (
  id         TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX IF NOT EXISTS idx_session_user ON session(user_id);

CREATE TABLE IF NOT EXISTS airport (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  code     TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name     TEXT NOT NULL,
  city     TEXT NOT NULL,
  country  TEXT NOT NULL,
  timezone TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS aircraft (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  model        TEXT NOT NULL,
  registration TEXT NOT NULL UNIQUE COLLATE NOCASE,
  total_seats  INTEGER NOT NULL CHECK (total_seats > 0),
  rows         INTEGER NOT NULL CHECK (rows > 0),
  columns      INTEGER NOT NULL CHECK (columns > 0),
  -- extra: comma separated row numbers of the exit rows. they use the exit_row seat extra fee.
  exit_rows    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS aircraft_cabin (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  aircraft_id    INTEGER NOT NULL REFERENCES aircraft(id) ON DELETE CASCADE,
  class          TEXT NOT NULL CHECK (class IN (${list(SEAT_CLASSES)})),
  start_row      INTEGER NOT NULL CHECK (start_row >= 1),
  end_row        INTEGER NOT NULL,
  columns_layout TEXT NOT NULL CHECK (columns_layout GLOB '[0-9]*' AND columns_layout NOT GLOB '*[^0-9-]*'),
  CHECK (end_row >= start_row),
  UNIQUE (aircraft_id, class)
);

CREATE TABLE IF NOT EXISTS flight (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  flight_number          TEXT NOT NULL,
  airline                TEXT NOT NULL,
  aircraft_id            INTEGER NOT NULL REFERENCES aircraft(id),
  origin_airport_id      INTEGER NOT NULL REFERENCES airport(id),
  destination_airport_id INTEGER NOT NULL REFERENCES airport(id),
  departure_at           TEXT NOT NULL,
  arrival_at             TEXT NOT NULL,
  duration_min           INTEGER NOT NULL CHECK (duration_min > 0),
  terminal               TEXT NOT NULL,
  gate                   TEXT NOT NULL,
  boarding_at            TEXT NOT NULL,
  checkin_open_at        TEXT NOT NULL,
  checkin_close_at       TEXT NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN (${list(FLIGHT_STATUSES)})),
  delay_minutes          INTEGER NOT NULL DEFAULT 0 CHECK (delay_minutes >= 0),
  delay_reason           TEXT,
  meal_service           TEXT NOT NULL,
  notes                  TEXT,
  created_by             INTEGER REFERENCES user(id),
  deleted_at             TEXT,
  CHECK (origin_airport_id <> destination_airport_id),
  CHECK (arrival_at > departure_at)
);
CREATE INDEX IF NOT EXISTS idx_flight_departure ON flight(departure_at);
CREATE INDEX IF NOT EXISTS idx_flight_route ON flight(origin_airport_id, destination_airport_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_flight_number_departure
  ON flight(flight_number, departure_at) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS seat_price (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  flight_id  INTEGER NOT NULL REFERENCES flight(id) ON DELETE CASCADE,
  class      TEXT NOT NULL CHECK (class IN (${list(SEAT_CLASSES)})),
  base_price INTEGER NOT NULL CHECK (base_price >= 0),
  UNIQUE (flight_id, class)
);

CREATE TABLE IF NOT EXISTS fare_rule (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  flight_id         INTEGER NOT NULL REFERENCES flight(id) ON DELETE CASCADE,
  class             TEXT NOT NULL CHECK (class IN (${list(SEAT_CLASSES)})),
  cabin_baggage_kg  INTEGER NOT NULL CHECK (cabin_baggage_kg >= 0),
  checked_baggage_kg INTEGER NOT NULL CHECK (checked_baggage_kg >= 0),
  is_refundable     INTEGER NOT NULL CHECK (is_refundable IN (0, 1)),
  refund_percent    INTEGER NOT NULL CHECK (refund_percent BETWEEN 0 AND 100),
  change_fee        INTEGER NOT NULL DEFAULT 0 CHECK (change_fee >= 0),
  UNIQUE (flight_id, class)
);

CREATE TABLE IF NOT EXISTS seat_extra (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  flight_id INTEGER NOT NULL REFERENCES flight(id) ON DELETE CASCADE,
  type      TEXT NOT NULL CHECK (type IN (${list(SEAT_EXTRA_TYPES)})),
  fee       INTEGER NOT NULL CHECK (fee >= 0),
  UNIQUE (flight_id, type)
);

-- one row per real seat. aisle cells have no row, they only exist in the loaded 2d array.
CREATE TABLE IF NOT EXISTS seat_state (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  flight_id       INTEGER NOT NULL REFERENCES flight(id) ON DELETE CASCADE,
  row             INTEGER NOT NULL CHECK (row >= 0),
  col             INTEGER NOT NULL CHECK (col >= 0),
  seat_label      TEXT NOT NULL,
  class           TEXT NOT NULL CHECK (class IN (${list(SEAT_CLASSES)})),
  state           TEXT NOT NULL DEFAULT 'available' CHECK (state IN (${list(SEAT_STATES)})),
  hold_expires_at TEXT,
  held_by         INTEGER REFERENCES user(id),
  UNIQUE (flight_id, row, col),
  UNIQUE (flight_id, seat_label),
  CHECK ((state = 'held' AND hold_expires_at IS NOT NULL AND held_by IS NOT NULL)
      OR (state <> 'held' AND hold_expires_at IS NULL AND held_by IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_seat_state_hold ON seat_state(state, hold_expires_at);

CREATE TABLE IF NOT EXISTS booking (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  pnr           TEXT NOT NULL UNIQUE,
  user_id       INTEGER NOT NULL REFERENCES user(id),
  trip_type     TEXT NOT NULL CHECK (trip_type IN (${list(TRIP_TYPES)})),
  contact_name    TEXT NOT NULL,
  contact_email   TEXT NOT NULL,
  contact_phone   TEXT NOT NULL,
  contact_address TEXT NOT NULL,
  subtotal      INTEGER NOT NULL CHECK (subtotal >= 0),
  taxes         INTEGER NOT NULL DEFAULT 0 CHECK (taxes >= 0),
  fees          INTEGER NOT NULL DEFAULT 0 CHECK (fees >= 0),
  discount      INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0),
  -- extra: the promo code used, so it is counted once when the booking is paid.
  promo_code    TEXT,
  total         INTEGER NOT NULL CHECK (total >= 0),
  status        TEXT NOT NULL DEFAULT 'held' CHECK (status IN (${list(BOOKING_STATUSES)})),
  created_at    TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX IF NOT EXISTS idx_booking_user ON booking(user_id);

-- extra: which flights and seats a booking is for. it lets a declined payment be retried while the seats are still held.
CREATE TABLE IF NOT EXISTS booking_leg (
  booking_id INTEGER NOT NULL REFERENCES booking(id) ON DELETE CASCADE,
  leg_index  INTEGER NOT NULL,
  flight_id  INTEGER NOT NULL REFERENCES flight(id),
  seats      TEXT NOT NULL,
  PRIMARY KEY (booking_id, leg_index)
);
CREATE TABLE IF NOT EXISTS passenger (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id              INTEGER NOT NULL REFERENCES booking(id) ON DELETE CASCADE,
  passenger_type          TEXT NOT NULL CHECK (passenger_type IN (${list(PASSENGER_TYPES)})),
  -- extra: an infant points to the adult passenger it travels with.
  linked_adult_id         INTEGER REFERENCES passenger(id),
  title                   TEXT NOT NULL,
  first_name              TEXT NOT NULL,
  middle_name             TEXT,
  last_name               TEXT NOT NULL,
  date_of_birth           TEXT NOT NULL,
  gender                  TEXT NOT NULL CHECK (gender IN (${list(GENDERS)})),
  nationality             TEXT NOT NULL,
  id_type                 TEXT NOT NULL CHECK (id_type IN (${list(ID_TYPES)})),
  id_number               TEXT NOT NULL,
  id_expiry               TEXT NOT NULL,
  issuing_country         TEXT,
  email                   TEXT NOT NULL,
  phone                   TEXT NOT NULL,
  address                 TEXT NOT NULL,
  emergency_contact_name  TEXT NOT NULL,
  emergency_contact_phone TEXT NOT NULL,
  meal_preference         TEXT,
  special_assistance      TEXT,
  frequent_flyer_number   TEXT,
  CHECK ((passenger_type = 'infant') = (linked_adult_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_passenger_booking ON passenger(booking_id);

CREATE TABLE IF NOT EXISTS ticket (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_number   TEXT NOT NULL UNIQUE,
  booking_id      INTEGER NOT NULL REFERENCES booking(id) ON DELETE CASCADE,
  passenger_id    INTEGER NOT NULL REFERENCES passenger(id),
  flight_id       INTEGER NOT NULL REFERENCES flight(id),
  seat_label      TEXT,
  class           TEXT NOT NULL CHECK (class IN (${list(SEAT_CLASSES)})),
  fare            INTEGER NOT NULL CHECK (fare >= 0),
  seat_fee        INTEGER NOT NULL DEFAULT 0 CHECK (seat_fee >= 0),
  baggage_kg      INTEGER NOT NULL CHECK (baggage_kg >= 0),
  boarding_group  TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'booked' CHECK (status IN (${list(TICKET_STATUSES)})),
  qr_code_data    TEXT NOT NULL,
  issued_at       TEXT NOT NULL DEFAULT (${NOW}),
  checked_in_at   TEXT,
  UNIQUE (passenger_id, flight_id)
);
CREATE INDEX IF NOT EXISTS idx_ticket_flight ON ticket(flight_id);
CREATE INDEX IF NOT EXISTS idx_ticket_booking ON ticket(booking_id);
-- second line of defence against double booking: one live ticket per seat per flight.
CREATE UNIQUE INDEX IF NOT EXISTS uq_ticket_live_seat
  ON ticket(flight_id, seat_label)
  WHERE seat_label IS NOT NULL AND status IN ('booked', 'checked_in', 'boarded', 'no_show');

CREATE TABLE IF NOT EXISTS payment (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL REFERENCES booking(id) ON DELETE CASCADE,
  method     TEXT NOT NULL,
  amount     INTEGER NOT NULL CHECK (amount >= 0),
  status     TEXT NOT NULL CHECK (status IN (${list(PAYMENT_STATUSES)})),
  reference  TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX IF NOT EXISTS idx_payment_booking ON payment(booking_id);

CREATE TABLE IF NOT EXISTS promo_code (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  discount_type TEXT NOT NULL CHECK (discount_type IN (${list(AMOUNT_TYPES)})),
  value         INTEGER NOT NULL CHECK (value > 0),
  valid_from    TEXT NOT NULL,
  valid_to      TEXT NOT NULL,
  max_uses      INTEGER NOT NULL CHECK (max_uses > 0),
  used_count    INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  CHECK (valid_to > valid_from),
  CHECK (discount_type <> 'percent' OR value <= 100)
);

CREATE TABLE IF NOT EXISTS tax_fee_config (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL UNIQUE,
  -- extra: tells taxes apart from fees, because booking stores them in separate columns.
  category   TEXT NOT NULL CHECK (category IN (${list(TAX_FEE_CATEGORIES)})),
  type       TEXT NOT NULL CHECK (type IN (${list(AMOUNT_TYPES)})),
  value      INTEGER NOT NULL CHECK (value >= 0),
  applies_to TEXT NOT NULL CHECK (applies_to IN (${list(TAX_FEE_APPLIES_TO)})),
  CHECK (type <> 'percent' OR value <= 100)
);

CREATE TABLE IF NOT EXISTS flight_status_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  flight_id  INTEGER NOT NULL REFERENCES flight(id) ON DELETE CASCADE,
  old_status TEXT NOT NULL CHECK (old_status IN (${list(FLIGHT_STATUSES)})),
  new_status TEXT NOT NULL CHECK (new_status IN (${list(FLIGHT_STATUSES)})),
  reason     TEXT,
  changed_by INTEGER REFERENCES user(id),
  created_at TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX IF NOT EXISTS idx_flight_status_log_flight ON flight_status_log(flight_id);

CREATE TABLE IF NOT EXISTS notification (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  body       TEXT NOT NULL,
  read       INTEGER NOT NULL DEFAULT 0 CHECK (read IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX IF NOT EXISTS idx_notification_user ON notification(user_id, read);

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id    INTEGER REFERENCES user(id),
  action      TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id   INTEGER,
  -- extra: small json text describing what changed.
  details     TEXT,
  created_at  TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log(created_at);

-- draft only. behind FEATURE_PASSWORD_RESET, which is off. not secure, see auth module.
CREATE TABLE IF NOT EXISTS password_reset (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  token      TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0 CHECK (used IN (0, 1))
);
`;
