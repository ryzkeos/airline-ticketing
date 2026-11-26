# Project Rules and UI Logic

Everything learned while building Airline Ticketing, written as rules for the next project. Read it fully before generating code. Each rule exists because skipping it caused a bug or a rework.

## 1. Working Style

- Replies are short, clear, professional. No em dashes. Avoid deep or uncommon words.
- Copyable commands and code that someone types are all lowercase.
- Start a task with one sentence saying what you will do. Use a task list. Check the work last: run tests, build, and look at screenshots.
- Do not stop to ask when the request is clear. Pick the most reasonable reading, say it in the final reply (for example "I read this as a left border only").
- Final report: what changed per area, what was and was not verified, one note on anything interpreted. Do not recap the steps.
- Keep the scope small. One request item maps to one visible change. Do not add features nobody asked for.

## 2. Git and Delivery

- Base every task branch on `develop`. Pull `develop` first.
- Branch names are lowercase snake_case: `feature_*`, `fix_*`, `docs_*`, `chore_*`, `refactor_*`.
- One logical change per commit. Commit messages are lowercase and end with the attribution lines the session gives.
- Review `git status` before committing. Never commit secrets, `.env`, build output, temp files.
- Open a PR into `develop` (never `main`). The user has authorized merging into `develop` for this project, so merge after tests pass. If `gh pr create` is blocked, use `gh api repos/<owner>/<repo>/pulls` and `.../merge`.
- The proxy may block branch deletion. Say that the remote branch remains.
- Update the README whenever install, usage, behavior or architecture changes.
- Run before every PR: backend tests, frontend tests, typecheck, production build.

## 3. Stack, Ports, Names

- Frontend: React + TypeScript + Vite. Backend: Node + Express + TypeScript. Database: SQLite (better-sqlite3). Tests: vitest (+ supertest, + testing-library with jsdom).
- Ports: backend 4002, frontend 6002. Host `0.0.0.0` for both. Vite `allowedHosts: true`. Proxy `/api` to the backend so the cookie stays same origin.
- Naming: variables, functions, files, folders are `snake_case`. Constants `UPPER_SNAKE_CASE`. Classes and React components `PascalCase`. Hooks `use_*`.
- Project root: the repository root holds `backend/`, `frontend/`, `README.md` and `docs/`. There is no wrapper folder.
- App display name is exactly "Airline Ticketing" (no dash). Never let a slug leak into UI text.
- Money is stored as integer cents. Dates are stored in UTC ISO strings. Show times in the airport time zone.

## 4. UI Text Rules

- Title Case for: headers, labels, placeholders, buttons, menu items, table headers, badges, toasts, and any phrase or one to two sentences. This applies to frontend text, backend API messages, and seed data.
- Sentence case for longer text (three sentences or more, paragraphs).
- Minor words stay lowercase inside Title Case (to, of, for, and, or, a, the, at, in, on, by, with), except at the start. Phrasal verbs like "Check In", "Log Out", "Sign Up" are capitalized.
- Do not title case: codes (PNR, seat labels), emails, user data, ticket numbers, role names in tests.
- Titles stored in data (like "ms") are displayed with the first letter capitalized.
- Error text and empty states follow the same case rules. Never show `undefined`, `null`, `[object Object]`. Missing values show an em dash style placeholder or are hidden.

## 5. Backend Rules

- Response shapes: `{ data }`, `{ data, meta }`, `{ error: { code, message, details? } }`. One error shape everywhere.
- Validate every input with zod. Optional text filters must treat empty strings as missing.
- Roles are enforced by the backend on every route (`require_role`). Hiding a button is never security.
- Sessions use an HttpOnly, SameSite=Lax cookie. Never put secrets in URLs or browser storage.
- CSRF guard: state changing requests with an `Origin` header must come from an allowed origin.
- CORS: answer preflight and send `Access-Control-Allow-Origin` (the exact origin, never `*` with credentials), `Allow-Credentials`, `Vary: Origin` only to allowed origins. Allowed means: in `FRONTEND_ORIGIN` list, `*` in list, same host name as the request, or (outside production) localhost and private network addresses. Helmet gets `crossOriginResourcePolicy: cross-origin`.
- Multi-step writes (booking, cancel, hold) run in one immediate transaction (`db.transaction(fn).immediate()`).
- List endpoints that a UI filters should accept every filter as optional. With no filter they return everything useful (upcoming open flights), plus a free text `q`.
- When a list needs a derived flag for the UI (for example `can_cancel`), compute it on the server in the list response. The client must not guess business rules.
- Seeds create realistic sample data and use the same text rules as the UI.
- Keep a test for each new rule. Test names say the behavior.

## 6. Frontend Structure

- `src/pages` (one file per route), `src/components/{common,navigation,auth,booking,seat_map,...}`, `src/layouts`, `src/services` (api calls), `src/state` (contexts), `src/shared/{hooks,utils}`, `src/styles`, `src/types`, `src/config`.
- All API calls go through one `api_service`. Errors become one `ApiError` with a friendly message. Never show raw backend errors.
- Pages never fetch with raw `fetch`. Use `use_async_data` (status: loading, error, success) and always render all four states: loading skeleton, error with retry, empty state, data.
- Custom components replace every native control: `Modal`, `Toast`, `TextField`, `SelectField` (custom chevron), icons. No `alert`, `confirm`, `prompt`.
- Icon set is one `Icon` component with named paths. Add new icons there (filter, bell, ticket, edit, refresh, home, help, arrow_right...). Icon-only buttons always have `aria-label` and a `title`.
- Dev server proxy keeps `API_BASE = "/api"`. `VITE_API_URL` overrides it for direct cross origin use.

## 7. Design Tokens and Theme

- All colors, spacing, radius, border width, shadows, type sizes, touch target size, control height are CSS variables in `tokens.css`. Components use tokens only. No repeated raw colors.
- Light and dark themes are both supported. A component never assumes a fixed background.
- Shared tokens that must stay equal across controls (for example `--control_height: 3rem`) are used on both controls that sit side by side.
- Respect `prefers-reduced-motion`: disable slide and long animations, fall back to ellipsis.
- Visible focus ring on every interactive element. Touch targets at least `--touch_target` (44px).

## 8. Layout and Justification Logic

These rules decide how the UI is balanced. Apply them by default.

1. Minimalism first: containers have a border and a quiet background or just a bottom border. Rows in lists are one line with a bottom border, not boxed cards, unless a box is requested.
2. One row, no wrap: list rows and key info rows use `display:flex; justify-content:space-between; flex-wrap:nowrap; white-space:nowrap`, each cell `overflow:hidden; text-overflow:ellipsis; min-width:0`. The wrapper scrolls horizontally (`overflow-x:auto`) when the row has a minimum readable width (for example `min-width:52rem`). The page never scrolls sideways.
3. Titles on the left, actions on the right. A header row is `title (left) ... actions (right)`, vertically centered (`align-items:center`).
4. A status tag sits immediately to the right of the title or number it describes (booking number, flight tickets title), not on a separate line.
5. Section headers use one pattern: `.section_head` = heading left, note or tag right, same baseline.
6. Primary action buttons are right aligned (`row_actions_end`). Exceptions: profile form buttons span the full width of the card.
7. Equal things share space evenly: items in a row use `flex:1 1 <basis>` so one item fills the row, two split it, three split it, and the last wrapped row stretches. This applies to filter fields, legends, export buttons, modal footers.
8. Side by side controls must have the same height. Set the same `height` and `min-height` from one token, remove the field's outer margin, and align to the top (`align-items:start`) because the field has an error slot below.
9. Centered content on large screens uses a width in percent (profile page: 80%, centered) and full width on phones.
10. Two column cards are equal width and equal height (`grid-template-columns:1fr 1fr; align-items:stretch`), stacking on small screens.
11. A thing that is alone in its row on a small screen spans the row (`flex:1 1 100%`). Two things alone share the row evenly.
12. No slightly up or down placements. If two items sit on one row, check their top and height with `getBoundingClientRect()` in a screenshot script, not by eye.

## 9. Tables

- Every table is inside `TableWrapper` (`overflow:auto`, max height and width, focusable, `role="region"` with a label). The wrapper scrolls, not the page.
- Alignment is automatic per column in `TableWrapper`: a column is centered when every body cell is short (20 characters or less), or is a number, date, tag, icon or button. Otherwise the column is left aligned. Header and cells of a column share the alignment (`data-align`). Cells with `truncate` class force left. Long values truncate with ellipsis and `title`.
- Row actions are icon buttons (`IconButton` with `aria-label`). The header of an action column is always "Actions". Destructive icons use the danger color. Disabled icons are dimmed and explain why in `title`.
- Empty and loading states replace the table, they are not rows.

## 10. Forms

- Floating label: label sits inline at rest, floats up on focus or value, left aligned, smaller, centered on the top border line with the form background so it breaks the border.
- Under a field there is a fixed height slot for errors only. Errors appear in that slot, so the layout never moves. No help text under fields (a help icon opens a dialog instead). Exception: short hints where the user asked for them.
- Password fields: eye reveal icon at the right, help icon to its left that opens the Password Help dialog (shared component, list left aligned). Signup also has a re-enter password field with the same icons.
- Text in auth cards is centered except fields and placeholders. Card title is the app name, subtext below it.
- Validation messages are inline for fields, toasts for short non-field errors, modals only when a decision is needed. Preserve input on failure. Async buttons show loading and block double submit.
- Custom pickers, no native controls: dates use `DateField` (read only input, calendar icon, calendar layer in a portal, keyboard support, value is `YYYY-MM-DD`). Selects use `SelectField` with the `chevron_down` icon. Never use `type="date"`, `time` or `month` inputs. Native parts are hidden in every browser in `components.css` (date indicator, number spinners, search cancel button, `::-ms-reveal`, `::-ms-clear`, `::-ms-expand`, `-moz-appearance`, autofill buttons). Only the option list of a select stays native.
- Search boxes: input with the search icon button inside at the right. A separate filter icon button toggles the filter panel (`aria-expanded`, `aria-controls`).
- Filter panels use a flex-wrap grid of fields (`flex:1 1 11rem`) and a right aligned Apply and Clear row.

## 10b. File and Image Uploads

- Send the file as the raw request body with its own content type (`PUT`), not as json. The backend uses `express.raw` with a limit on that one route only.
- The backend allows a short list of types (png, jpeg, webp, never svg), checks the first bytes against the claimed type, enforces the size limit (413 with a friendly message), and stores the bytes in its own table with `ON DELETE CASCADE`.
- Serve private images only to the owner, with the stored type and `Cache-Control: private`. Put a version value (the update time) on the user object and in the image url (`?v=`) so a new picture replaces the cached one.
- The client checks type and size first only to save a round trip. The server decides.
- Show the picture in a circle with `object-fit:cover`. When there is no picture, or it fails to load, show the initials. Decorative avatars use empty `alt` because the name is next to them.
- Upload UI: a hidden file input (with an accessible label) opened by a visible button. Buttons show loading and are disabled while busy. Show a toast for success and for each error. Button labels switch between "Upload Photo" and "Change Photo", and "Remove Photo" appears only when a picture exists.
- Layout of the profile summary: avatar, text, actions in one row on desktop (actions right aligned). On phones the summary is centered and the buttons split the full row.

## 11. Header and Navigation

- Header: brand left. Right side, one row, never wraps: My Bookings (icon), Notifications (icon), theme toggle, profile div.
- Profile div: circular avatar (the profile picture, or initials when there is none), name, chevron down. No background. Only a left border line. On small screens show only avatar and chevron (keep the name as `aria-label`).
- Clicking the profile div opens a floating menu below it: Home, Profile, Admin (admins only), Log Out. It is a real menu: `aria-haspopup`, `aria-expanded`, items `role="menuitem"`, arrow keys, Home and End, Escape closes and returns focus, outside click closes.
- No header on landing and auth pages for visitors.
- Admin navigation: one row spanning the parent width, items equal and centered (`flex:1 0 auto`, nowrap), `overflow-x:auto` when too narrow.
- Browser tab icon is the app logo (`public/favicon.svg`).

## 12. Flow Rules (Booking)

- The home page for a logged in user is the flight list. The old search address redirects to it and keeps the query.
- Flight row (one line): number (and Delayed note), times with airport codes and an arrow, date and duration, From price with class and hints, Choose button. No airline text under the number.
- Seats decide the number of passengers: the first flight allows 1 to (9 minus infants) seats. Each seat creates a passenger card. Later flights of a round trip must match that seat count. Children and infants from the search are kept, adults fill the rest, infants never exceed adults.
- Your Seats: header with count, one row per seat (seat, class, price), buttons right.
- Passenger card: header row with "Passenger N" left and the age category right. Field labels do not repeat the passenger number.
- Your Trip: one row per flight on desktop, two rows on small screens. Back to Search and Pay Now right aligned, split the width on phones.
- Seat legend: every item has its own faint box. Boxes share the row evenly.
- Seat page buttons on phones use short labels ("Back", "Continue") with the full label in `aria-label`.
- Booking details: header with number and tag left, Back right. Check In right, full width when alone. Ticket facts in two rows of five on wide screens beside a vertically centered QR. On phones two columns, QR centered and full width. Values stay on one line; a value wider than its box slides, pauses, slides back, pauses, repeats (`Marquee`).
- Payment section: header with total, one row per payment (status tag, method, reference, amount). On phones a compact two-line row.
- Bookings table: View and Cancel icons in Actions. Cancel is disabled when the flight departed or no ticket is refundable (server `can_cancel`).

## 13. Responsive Rules

- Mobile first. No fixed widths for primary layouts. Prefer flex, grid, `minmax`, `clamp`, percentages. Break at 40rem (phones) and 48 to 56rem (two column layouts).
- Use CSS for layout changes, not JS. Do not build two versions of one component. Use `ResponsiveLabel` (long and short spans) when a label must shorten.
- Check every changed page at 1100px and 390px.
- Tables and long rows scroll inside their wrapper.
- On phones: modal footers split the width, pager buttons split the width, page header buttons fill the row, export buttons fill the row.

## 14. Accessibility

- Semantic HTML. Custom controls get roles, labels, states. Lists stay lists (`ul` with `li`, `plain_list` removes bullets). Do not put a role on `li`.
- Modals trap focus, block the page (`inert` on the app root, ref counted for nested dialogs), return focus on close.
- Never use color alone for status: tags carry text.
- Inputs have labels and error text linked to them.

## 15. Testing and Verification

- Test behavior, not markup. Use roles and accessible names. Update tests when UI text or structure changes by design.
- Mock the API by `"METHOD /path?exact_query"`. Query order in the mock must match the service order. If you change how a query is built, update the mocks.
- Add tests for: each new endpoint filter, each new rule, each new empty or error state, keyboard behavior of menus.
- Visual check with headless chromium (`NODE_PATH=$(npm root -g) node script.js`): mock `**/api/auth/me` and the needed routes with `page.route`, start vite in the background, kill it afterwards (`pkill -f vite`). Use screenshots for look, and `getBoundingClientRect()` for alignment numbers.
- Before reporting: tests pass, typecheck passes, build passes, screenshots viewed. Say what was not verified.

## 16. Mistakes To Avoid (Seen Before)

- Greedy regex across a whole file (`.*?` with DOTALL) matched far-away code and changed the wrong buttons. Use single-line patterns, then `git diff --stat`.
- Wrapping a whole list in one box when the request was one box per item. Re-read the wording: "its own wrapper" means each item.
- Gradient text clipped descenders. Add bottom padding and a safe line-height.
- A nested dialog removed `inert` from the page when it closed. Use a ref counted open dialog counter.
- Error text pushing fields down. Reserve a fixed error slot and verify with bounding boxes.
- Headers that wrap on phones. Use `flex-wrap:nowrap`, hide the name, and truncate the brand.
- Mocks that no longer match the query order after a service change.
- Elements that look aligned but differ by a few pixels (field margin plus error slot). Measure.
- Interpretation gaps: when a request is ambiguous (for example "horizontal line to left side"), choose the simplest reading and state it.
- Do not claim a check you did not run (mobile views, backend tests). Say so.
- A permission or proxy block (branch delete, `gh pr create`) is reported plainly, with the working alternative used.

## 17. New Project Checklist

1. Create `project-v0.1/{backend,frontend,README.md}` and the folders that the app needs only.
2. Tokens first (colors, spacing, type, control height, touch target), light and dark.
3. Common components: Button, IconButton, Icon, TextField, SelectField, Modal, Toast, Banner, TableWrapper, Skeleton, EmptyState, ErrorState, Marquee, ResponsiveLabel, ProfileMenu.
4. Backend: env loader, error shape, origin and CORS middleware, session auth, role middleware, one module per domain, tests per route.
5. Pages with all four data states, title case text, responsive rules applied.
6. Tests, build, screenshots at 1100px and 390px.
7. README with install, usage, ports, other device access, version history starting at v0.1.
