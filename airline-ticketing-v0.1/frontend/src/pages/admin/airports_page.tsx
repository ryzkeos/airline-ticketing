import { useState, type ChangeEvent, type FormEvent } from "react";
import { Banner } from "../../components/common/banner";
import { Button } from "../../components/common/button";
import { use_confirm } from "../../components/common/confirm_provider";
import { Icon } from "../../components/common/icon";
import { Modal } from "../../components/common/modal";
import { SkeletonLines } from "../../components/common/skeleton";
import { EmptyState, ErrorState } from "../../components/common/state_blocks";
import { TableWrapper } from "../../components/common/table_wrapper";
import { TextField } from "../../components/common/text_field";
import { use_toast } from "../../components/common/toast_provider";
import { admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { error_message_from, field_errors_from, required_errors, type FieldErrors } from "../../shared/utils/form_utils";
import type { AdminAirport, AirportInput } from "../../types/api_types";

const LABELS = { code: "Code", name: "Name", city: "City", country: "Country", timezone: "Time Zone" };
type FieldName = keyof typeof LABELS;

const EMPTY: Record<FieldName, string> = { code: "", name: "", city: "", country: "", timezone: "" };

interface AirportFormProps {
  /** null means a new airport */
  airport: AdminAirport | null;
  onClose: () => void;
  onSaved: () => void;
}

function AirportFormModal({ airport, onClose, onSaved }: AirportFormProps) {
  const toast = use_toast();
  const [values, set_values] = useState<Record<FieldName, string>>(
    airport
      ? { code: airport.code, name: airport.name, city: airport.city, country: airport.country, timezone: airport.timezone }
      : EMPTY,
  );
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);

  const change = (name: FieldName) => (event: ChangeEvent<HTMLInputElement>) =>
    set_values((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const missing = required_errors(values, LABELS);
    set_errors(missing);
    set_form_error(null);
    if (Object.keys(missing).length > 0) return;

    set_saving(true);
    try {
      const input: AirportInput = { ...values };
      if (airport) await admin_service.airports.update(airport.id, input);
      else await admin_service.airports.create(input);
      toast.show(airport ? "Airport Saved" : "Airport Added", "success");
      onSaved();
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  const field = (name: FieldName) => ({ label: LABELS[name], value: values[name], onChange: change(name), error: errors[name] });

  return (
    <Modal
      open
      title={airport ? `Edit ${airport.code}` : "Add Airport"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="airport_form" loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <form id="airport_form" onSubmit={submit} noValidate>
        {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
        <TextField {...field("code")} data-autofocus maxLength={3} autoCapitalize="characters" hint="3 Letters, for Example MNL" />
        <TextField {...field("name")} />
        <TextField {...field("city")} />
        <TextField {...field("country")} />
        <TextField {...field("timezone")} hint="For Example Asia/Manila. Times at This Airport Are Shown in This Zone." />
      </form>
    </Modal>
  );
}

export function AirportsPage() {
  const toast = use_toast();
  const confirm = use_confirm();
  const { status, data, error, reload } = use_async_data(admin_service.airports.list);
  // undefined: closed, null: adding, an airport: editing
  const [editing, set_editing] = useState<AdminAirport | null | undefined>(undefined);

  const remove = async (airport: AdminAirport) => {
    const sure = await confirm({
      title: `Delete ${airport.code}?`,
      message: `${airport.name} Will Be Removed. This Cannot Be Undone.`,
      confirm_label: "Delete",
      danger: true,
    });
    if (!sure) return;
    try {
      await admin_service.airports.remove(airport.id);
      toast.show(`${airport.code} Deleted`, "success");
      reload();
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    }
  };

  return (
    <div className="stack">
      <div className="page_header">
        <h1>Airports</h1>
        <Button onClick={() => set_editing(null)}>
          <Icon name="plane" size={18} />
          Add Airport
        </Button>
      </div>

      {!data && status === "loading" ? <SkeletonLines lines={5} label="Loading Airports" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load Airports"} on_retry={reload} /> : null}
      {data && data.length === 0 ? (
        <EmptyState title="No Airports Yet" description="Add the First Airport to Start Building Flights." />
      ) : null}
      {data && data.length > 0 ? (
        <TableWrapper label="Airports">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>City</th>
                <th>Country</th>
                <th>Time Zone</th>
                <th className="numeric">Flights</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.map((airport) => (
                <tr key={airport.id}>
                  <td>
                    <strong>{airport.code}</strong>
                  </td>
                  <td title={airport.name}>{airport.name}</td>
                  <td>{airport.city}</td>
                  <td>{airport.country}</td>
                  <td>{airport.timezone}</td>
                  <td className="numeric">{airport.flight_count}</td>
                  <td>
                    <div className="table_actions">
                      <Button variant="secondary" onClick={() => set_editing(airport)} aria-label={`Edit ${airport.code}`}>
                        Edit
                      </Button>
                      <Button variant="ghost" onClick={() => remove(airport)} aria-label={`Delete ${airport.code}`}>
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrapper>
      ) : null}

      {editing !== undefined ? (
        <AirportFormModal
          airport={editing}
          onClose={() => set_editing(undefined)}
          onSaved={() => {
            set_editing(undefined);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}
