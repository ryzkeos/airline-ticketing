import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Banner } from "../../components/common/banner";
import { Button, IconButton } from "../../components/common/button";
import { use_confirm } from "../../components/common/confirm_provider";
import { Icon } from "../../components/common/icon";
import { Modal } from "../../components/common/modal";
import { SelectField } from "../../components/common/select_field";
import { SkeletonLines } from "../../components/common/skeleton";
import { EmptyState, ErrorState } from "../../components/common/state_blocks";
import { TableWrapper } from "../../components/common/table_wrapper";
import { TextField } from "../../components/common/text_field";
import { use_toast } from "../../components/common/toast_provider";
import { SeatLegend, SeatMap } from "../../components/seat_map/seat_map";
import { ApiError } from "../../services/api_service";
import { admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { use_debounced_value } from "../../shared/hooks/use_debounced_value";
import { error_message_from, field_errors_from, type FieldErrors } from "../../shared/utils/form_utils";
import { SEAT_CLASSES, class_label, type AdminAircraft, type Cabin, type LayoutPreview, type SeatClass } from "../../types/seat_types";
import { title_case } from "../../shared/utils/format_utils";

interface CabinDraft {
  key: number;
  class: SeatClass;
  start_row: string;
  end_row: string;
  columns_layout: string;
}

const CLASS_OPTIONS = SEAT_CLASSES.map((value) => ({ value, label: class_label(value) }));

/** the cabins as numbers, or null while a field is empty or not a whole number. */
function to_cabins(drafts: readonly CabinDraft[]): Cabin[] | null {
  const cabins: Cabin[] = [];
  for (const draft of drafts) {
    const start_row = Number(draft.start_row);
    const end_row = Number(draft.end_row);
    if (!Number.isInteger(start_row) || !Number.isInteger(end_row) || start_row < 1 || end_row < 1) return null;
    if (draft.columns_layout.trim() === "") return null;
    cabins.push({ class: draft.class, start_row, end_row, columns_layout: draft.columns_layout.trim() });
  }
  return cabins.length > 0 ? cabins : null;
}

type PreviewState =
  | { status: "idle" }
  | { status: "loading"; data?: LayoutPreview }
  | { status: "ready"; data: LayoutPreview }
  | { status: "error"; message: string };

/** asks the backend, which uses the real seat_array, what the layout would look like. */
function use_layout_preview(drafts: readonly CabinDraft[]): PreviewState {
  const cabins = useMemo(() => to_cabins(drafts), [drafts]);
  const key = use_debounced_value(JSON.stringify(cabins), 400);
  const [state, set_state] = useState<PreviewState>({ status: "idle" });

  useEffect(() => {
    const parsed = JSON.parse(key) as Cabin[] | null;
    if (!parsed) {
      set_state({ status: "idle" });
      return;
    }
    let cancelled = false;
    set_state((current) => ({ status: "loading", data: "data" in current ? current.data : undefined }));
    admin_service.aircraft
      .preview(parsed)
      .then((data) => {
        if (!cancelled) set_state({ status: "ready", data });
      })
      .catch((caught: unknown) => {
        if (!cancelled) set_state({ status: "error", message: error_message_from(caught) });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}

function LayoutPreviewBox({ preview }: { preview: PreviewState }) {
  if (preview.status === "idle") {
    return <p>Fill in Every Cabin to See the Seat Map.</p>;
  }
  if (preview.status === "error") return <Banner kind="danger">{preview.message}</Banner>;
  const data = preview.status === "ready" ? preview.data : preview.data;
  if (!data) return <SkeletonLines lines={4} label="Building the Seat Map" />;
  return (
    <div className="preview_box">
      <p>
        {data.dimensions.total_seats} Seats, {data.dimensions.rows} Rows, {data.dimensions.columns} Columns
        {preview.status === "loading" ? " (updating)" : ""}
      </p>
      <SeatMap map={data.seat_map} label="Seat Map Preview" />
      <SeatLegend />
    </div>
  );
}

let next_key = 1;
const new_key = () => next_key++;

function drafts_for(aircraft: AdminAircraft | null): CabinDraft[] {
  if (!aircraft) return [{ key: new_key(), class: "economy", start_row: "1", end_row: "10", columns_layout: "3-3" }];
  return aircraft.cabins.map((cabin) => ({
    key: new_key(),
    class: cabin.class,
    start_row: String(cabin.start_row),
    end_row: String(cabin.end_row),
    columns_layout: cabin.columns_layout,
  }));
}

/** messages for problems inside the cabins list, which have no field of their own on screen. */
function cabin_problems(error: unknown): string[] {
  if (!(error instanceof ApiError)) return [];
  return error.details
    .filter((detail) => detail.field.startsWith("cabins"))
    .map((detail) => {
      const [, index, name] = detail.field.split(".");
      const place = index !== undefined && /^\d+$/.test(index) ? `Cabin ${Number(index) + 1}` : "cabins";
      return `${place}${name ? ` ${title_case(name)}` : ""}: ${detail.message}`;
    });
}

interface AircraftFormProps {
  aircraft: AdminAircraft | null;
  onClose: () => void;
  onSaved: () => void;
}

function AircraftFormModal({ aircraft, onClose, onSaved }: AircraftFormProps) {
  const toast = use_toast();
  const [model, set_model] = useState(aircraft?.model ?? "");
  const [registration, set_registration] = useState(aircraft?.registration ?? "");
  const [exit_rows, set_exit_rows] = useState((aircraft?.exit_rows ?? []).join(", "));
  const [drafts, set_drafts] = useState<CabinDraft[]>(() => drafts_for(aircraft));
  const [errors, set_errors] = useState<FieldErrors>({});
  const [problems, set_problems] = useState<string[]>([]);
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);
  const preview = use_layout_preview(drafts);
  const locked = (aircraft?.flight_count ?? 0) > 0;
  const form_ref = useRef<HTMLFormElement>(null);

  const change_cabin = (key: number, field: keyof Omit<CabinDraft, "key">, value: string) =>
    set_drafts((current) => current.map((draft) => (draft.key === key ? { ...draft, [field]: value } : draft)));

  const add_cabin = () =>
    set_drafts((current) => {
      const used = new Set(current.map((draft) => draft.class));
      const next_class = SEAT_CLASSES.find((value) => !used.has(value)) ?? "economy";
      const last_end = Math.max(0, ...current.map((draft) => Number(draft.end_row) || 0));
      return [...current, { key: new_key(), class: next_class, start_row: String(last_end + 1), end_row: String(last_end + 1), columns_layout: "3-3" }];
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const missing: FieldErrors = {};
    if (model.trim() === "") missing.model = "Model Is Required";
    if (registration.trim() === "") missing.registration = "Registration Is Required";
    const cabins = to_cabins(drafts);
    set_errors(missing);
    set_problems([]);
    set_form_error(cabins ? null : "Every Cabin Needs Whole Number Rows and a Layout");
    if (Object.keys(missing).length > 0 || !cabins) return;

    set_saving(true);
    try {
      const input = { model, registration, cabins, exit_rows };
      if (aircraft) await admin_service.aircraft.update(aircraft.id, input);
      else await admin_service.aircraft.create(input);
      toast.show(aircraft ? "Aircraft Saved" : "Aircraft Added", "success");
      onSaved();
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_problems(cabin_problems(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  return (
    <Modal
      open
      wide
      title={aircraft ? `Edit ${aircraft.registration}` : "Add Aircraft"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="aircraft_form" loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form id="aircraft_form" ref={form_ref} onSubmit={submit} noValidate>
        {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
        {problems.length > 0 ? (
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        ) : null}
        <div className="form_grid">
          <TextField label="Model" value={model} data-autofocus onChange={(event: ChangeEvent<HTMLInputElement>) => set_model(event.target.value)} error={errors.model} />
          <TextField
            label="Registration"
            value={registration}
            onChange={(event: ChangeEvent<HTMLInputElement>) => set_registration(event.target.value)}
            error={errors.registration}
            hint="For Example RP-C1234"
          />
        </div>

        <div className="form_grid">
          <TextField
            label="Exit Rows (Optional)"
            value={exit_rows}
            onChange={(event: ChangeEvent<HTMLInputElement>) => set_exit_rows(event.target.value)}
            error={errors.exit_rows}
            hint="Row Numbers Like 12, 13. They Use the Exit Row Seat Fee."
          />
        </div>

        <h3>Cabins</h3>
        {locked ? <Banner kind="info">The Layout Is Locked Because Flights Use This Aircraft. You Can Still Change the Model and Registration.</Banner> : null}
        {drafts.map((draft, index) => (
          <div className="repeat_row" key={draft.key}>
            <div className="repeat_row_header">
              <h3>Cabin {index + 1}</h3>
              {!locked && drafts.length > 1 ? (
                <IconButton label={`Remove Cabin ${index + 1}`} onClick={() => set_drafts((current) => current.filter((item) => item.key !== draft.key))}>
                  <Icon name="trash" />
                </IconButton>
              ) : null}
            </div>
            <div className="form_grid">
              <SelectField label="Class" options={CLASS_OPTIONS} value={draft.class} disabled={locked} onChange={(event) => change_cabin(draft.key, "class", event.target.value)} />
              <TextField label="Start Row" type="number" inputMode="numeric" min={1} value={draft.start_row} disabled={locked} onChange={(event: ChangeEvent<HTMLInputElement>) => change_cabin(draft.key, "start_row", event.target.value)} />
              <TextField label="End Row" type="number" inputMode="numeric" min={1} value={draft.end_row} disabled={locked} onChange={(event: ChangeEvent<HTMLInputElement>) => change_cabin(draft.key, "end_row", event.target.value)} />
              <TextField label="Seats per Row" value={draft.columns_layout} disabled={locked} onChange={(event: ChangeEvent<HTMLInputElement>) => change_cabin(draft.key, "columns_layout", event.target.value)} hint="For Example 3-3 or 2-4-2" />
            </div>
          </div>
        ))}
        {!locked ? (
          <Button variant="secondary" onClick={add_cabin} disabled={drafts.length >= SEAT_CLASSES.length}>
            <Icon name="plus" size={18} />
            Add Cabin
          </Button>
        ) : null}

        <h3 style={{ marginTop: "var(--space_5)" }}>Seat Map Preview</h3>
        <LayoutPreviewBox preview={preview} />
      </form>
    </Modal>
  );
}

function SeatsModal({ aircraft, onClose }: { aircraft: AdminAircraft; onClose: () => void }) {
  const { status, data, error, reload } = use_async_data(() => admin_service.aircraft.get(aircraft.id));
  return (
    <Modal open wide title={`${aircraft.registration} Seat Map`} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      {!data && status === "loading" ? <SkeletonLines lines={5} label="Loading the Seat Map" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load the Seat Map"} on_retry={reload} /> : null}
      {data ? (
        <div className="preview_box">
          <p>
            {data.total_seats} Seats, {data.rows} Rows, {data.columns} Columns
          </p>
          <SeatMap map={data.seat_map} label={`${aircraft.registration} Seat Map`} />
          <SeatLegend />
        </div>
      ) : null}
    </Modal>
  );
}

export function AircraftPage() {
  const toast = use_toast();
  const confirm = use_confirm();
  const { status, data, error, reload } = use_async_data(admin_service.aircraft.list);
  // undefined: closed, null: adding, an aircraft: editing
  const [editing, set_editing] = useState<AdminAircraft | null | undefined>(undefined);
  const [viewing, set_viewing] = useState<AdminAircraft | null>(null);

  const remove = async (aircraft: AdminAircraft) => {
    const sure = await confirm({
      title: `Delete ${aircraft.registration}?`,
      message: `${aircraft.model} and Its Cabin Layout Will Be Removed. This Cannot Be Undone.`,
      confirm_label: "Delete",
      danger: true,
    });
    if (!sure) return;
    try {
      await admin_service.aircraft.remove(aircraft.id);
      toast.show(`${aircraft.registration} Deleted`, "success");
      reload();
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    }
  };

  return (
    <div className="stack">
      <div className="page_header">
        <h1>Aircraft</h1>
        <Button onClick={() => set_editing(null)}>
          <Icon name="plus" size={18} />
          Add Aircraft
        </Button>
      </div>

      {!data && status === "loading" ? <SkeletonLines lines={5} label="Loading Aircraft" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load Aircraft"} on_retry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState title="No Aircraft Yet" description="Add an Aircraft and Its Cabins Before You Create Flights." /> : null}
      {data && data.length > 0 ? (
        <TableWrapper label="Aircraft">
          <table>
            <thead>
              <tr>
                <th>Registration</th>
                <th>Model</th>
                <th className="numeric">Seats</th>
                <th>Cabins</th>
                <th className="numeric">Flights</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.map((aircraft) => {
                const cabins = aircraft.cabins.map((cabin) => `${class_label(cabin.class)} ${cabin.columns_layout}`).join(", ");
                return (
                  <tr key={aircraft.id}>
                    <td>
                      <strong>{aircraft.registration}</strong>
                    </td>
                    <td title={aircraft.model}>{aircraft.model}</td>
                    <td className="numeric">{aircraft.total_seats}</td>
                    <td title={cabins}>{cabins}</td>
                    <td className="numeric">{aircraft.flight_count}</td>
                    <td>
                      <div className="table_actions">
                        <Button variant="secondary" onClick={() => set_viewing(aircraft)} aria-label={`View Seat Map of ${aircraft.registration}`}>
                          Seats
                        </Button>
                        <Button variant="secondary" onClick={() => set_editing(aircraft)} aria-label={`Edit ${aircraft.registration}`}>
                          Edit
                        </Button>
                        <Button variant="ghost" onClick={() => remove(aircraft)} aria-label={`Delete ${aircraft.registration}`}>
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableWrapper>
      ) : null}

      {editing !== undefined ? (
        <AircraftFormModal
          aircraft={editing}
          onClose={() => set_editing(undefined)}
          onSaved={() => {
            set_editing(undefined);
            reload();
          }}
        />
      ) : null}
      {viewing ? <SeatsModal aircraft={viewing} onClose={() => set_viewing(null)} /> : null}
    </div>
  );
}
