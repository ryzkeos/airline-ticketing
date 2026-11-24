import { Fragment } from "react";
import { Icon, type IconName } from "../common/icon";
import { class_label, type SeatMapCell, type SeatMapData, type SeatState } from "../../types/seat_types";

/** every seat state has an icon or a text label, so no state depends on color alone. */
const STATE_ICON: Partial<Record<SeatState | "selected", IconName>> = {
  held: "clock",
  booked: "x",
  blocked: "lock",
  selected: "check",
};

const STATE_TEXT: Record<SeatState | "selected", string> = {
  available: "Available",
  selected: "Selected",
  held: "Held",
  booked: "Booked",
  blocked: "Blocked",
};

interface SeatMapProps {
  map: SeatMapData;
  /** names the scroll area for screen readers */
  label?: string;
  /** when given, available seats become buttons */
  on_seat_select?: (seat: SeatMapCell) => void;
  /** seat labels that are picked right now */
  selected?: ReadonlySet<string>;
}

function seat_description(seat: SeatMapCell, shown_state: SeatState | "selected"): string {
  const parts = [`Seat ${seat.label}`, class_label(seat.class)];
  if (seat.is_window) parts.push("window");
  if (seat.is_aisle) parts.push("aisle");
  parts.push(shown_state === "held" && seat.held_by_me ? "Held by You" : STATE_TEXT[shown_state]);
  if (seat.passenger_name) parts.push(`Passenger ${seat.passenger_name}`);
  return parts.join(", ");
}

/**
 * draws a seat map array. each cell is a seat or a gap. it scales with the screen and
 * scrolls inside its own container, so a wide cabin never makes the page scroll sideways.
 */
export function SeatMap({ map, label = "Seat Map", on_seat_select, selected }: SeatMapProps) {
  let previous_class: string | undefined;

  return (
    <div className="seat_map_scroll" role="region" aria-label={label} tabIndex={0}>
      <div className="seat_map_grid" style={{ gridTemplateColumns: `var(--seat_row_label) repeat(${map.columns}, var(--seat_size))` }}>
        {map.cells.map((cells, row_index) => {
          const first_seat = cells.find((cell) => cell.type === "seat");
          const row_class = first_seat?.class;
          const starts_cabin = row_class !== undefined && row_class !== previous_class;
          if (row_class !== undefined) previous_class = row_class;

          return (
            <Fragment key={row_index}>
              {starts_cabin ? <div className="seat_cabin_title">{class_label(row_class)}</div> : null}
              <div className="seat_row_label" aria-hidden="true">
                {row_index + 1}
              </div>
              {cells.map((cell) => {
                if (cell.type === "not_a_seat" || !cell.label) {
                  return <span key={cell.col} className="seat_gap" aria-hidden="true" />;
                }
                const is_selected = selected?.has(cell.label) ?? false;
                const shown: SeatState | "selected" = is_selected ? "selected" : (cell.state ?? "available");
                const icon = STATE_ICON[shown];
                const pickable = Boolean(on_seat_select) && (cell.state === "available" || is_selected || cell.held_by_me === true);
                const class_name = `seat seat_${shown}${cell.held_by_me ? " seat_mine" : ""}`;
                const content = (
                  <>
                    <span className="seat_label">{cell.label}</span>
                    {icon ? <Icon name={icon} size={14} /> : null}
                  </>
                );
                const title = cell.passenger_name ? `${cell.label}: ${cell.passenger_name}` : undefined;

                return pickable ? (
                  <button
                    key={cell.col}
                    type="button"
                    className={class_name}
                    aria-label={seat_description(cell, shown)}
                    aria-pressed={is_selected}
                    title={title}
                    onClick={() => on_seat_select?.(cell)}
                  >
                    {content}
                  </button>
                ) : (
                  <div key={cell.col} className={class_name} role="img" aria-label={seat_description(cell, shown)} title={title}>
                    {content}
                  </div>
                );
              })}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

/** explains each look. every entry has text, and every taken state also has an icon. */
export function SeatLegend({ show_selected = false }: { show_selected?: boolean }) {
  const states: Array<SeatState | "selected"> = ["available", ...(show_selected ? (["selected"] as const) : []), "held", "booked", "blocked"];
  return (
    <ul className="seat_legend" aria-label="Seat Legend">
      {states.map((state) => {
        const icon = STATE_ICON[state];
        return (
          <li key={state}>
            <span className={`seat seat_${state} seat_legend_sample`} aria-hidden="true">
              {icon ? <Icon name={icon} size={14} /> : null}
            </span>
            {STATE_TEXT[state]}
          </li>
        );
      })}
    </ul>
  );
}
