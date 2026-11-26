import { useState, type ChangeEvent, type FormEvent } from "react";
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
import { admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { error_message_from, field_errors_from, type FieldErrors } from "../../shared/utils/form_utils";
import { format_money, title_case } from "../../shared/utils/format_utils";
import type { AmountType, PromoCode, TaxFee } from "../../types/flight_types";

const TYPE_OPTIONS = [
  { value: "percent", label: "Percent" },
  { value: "fixed", label: "Fixed Amount (PHP)" },
];

/** percent values are shown as 12%, fixed values as money. */
function show_amount(type: AmountType, value: number): string {
  return type === "percent" ? `${value}%` : format_money(value);
}

/** what the admin types: whole percent, or pesos for a fixed amount. null when it is not a number. */
function parse_amount(type: AmountType, text: string): number | null {
  if (type === "percent") return /^\d+$/.test(text.trim()) ? Number(text) : null;
  return /^\d+(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : null;
}
const amount_text = (type: AmountType, value: number) => (type === "percent" ? String(value) : (value / 100).toFixed(2));

interface FormShellProps {
  title: string;
  saving: boolean;
  form_error: string | null;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  children: React.ReactNode;
}

function FormShell({ title, saving, form_error, onClose, onSubmit, children }: FormShellProps) {
  return (
    <Modal open title={title} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
        <div className="stack">{children}</div>
        <div className="modal_footer">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Save</Button>
        </div>
      </form>
    </Modal>
  );
}

function TaxFeeForm({ item, onClose, onSaved }: { item: TaxFee | null; onClose: () => void; onSaved: () => void }) {
  const toast = use_toast();
  const [name, set_name] = useState(item?.name ?? "");
  const [category, set_category] = useState<string>(item?.category ?? "tax");
  const [type, set_type] = useState<AmountType>(item?.type ?? "percent");
  const [value, set_value] = useState(item ? amount_text(item.type, item.value) : "");
  const [applies_to, set_applies_to] = useState<string>(item?.applies_to ?? "fare");
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const amount = parse_amount(type, value);
    const found: FieldErrors = {};
    if (name.trim() === "") found.name = "Is Required";
    if (amount === null) found.value = type === "percent" ? "Enter a Whole Number, Like 12" : "Enter an Amount Like 250.00";
    set_errors(found);
    set_form_error(null);
    if (Object.keys(found).length > 0 || amount === null) return;
    set_saving(true);
    try {
      const input = { name, category: category as TaxFee["category"], type, value: amount, applies_to: applies_to as TaxFee["applies_to"] };
      if (item) await admin_service.tax_fees.update(item.id, input);
      else await admin_service.tax_fees.create(input);
      toast.show(item ? "Saved" : "Added", "success");
      onSaved();
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  return (
    <FormShell title={item ? "Edit Tax or Fee" : "Add Tax or Fee"} saving={saving} form_error={form_error} onClose={onClose} onSubmit={submit}>
      <TextField label="Name" value={name} onChange={(event: ChangeEvent<HTMLInputElement>) => set_name(event.target.value)} error={errors.name} />
      <SelectField label="Category" value={category} onChange={(event) => set_category(event.target.value)} options={[{ value: "tax", label: "Tax" }, { value: "fee", label: "Fee" }]} />
      <SelectField label="Type" value={type} onChange={(event) => set_type(event.target.value as AmountType)} options={TYPE_OPTIONS} />
      <TextField label={type === "percent" ? "Percent" : "Amount (PHP)"} inputMode="decimal" value={value} onChange={(event: ChangeEvent<HTMLInputElement>) => set_value(event.target.value)} error={errors.value} />
      <SelectField
        label="Applies To"
        value={applies_to}
        onChange={(event) => set_applies_to(event.target.value)}
        options={[{ value: "fare", label: "Fare" }, { value: "total", label: "Total" }, { value: "per_passenger", label: "Per Passenger" }]}
      />
    </FormShell>
  );
}

function PromoForm({ item, onClose, onSaved }: { item: PromoCode | null; onClose: () => void; onSaved: () => void }) {
  const toast = use_toast();
  const [code, set_code] = useState(item?.code ?? "");
  const [type, set_type] = useState<AmountType>(item?.discount_type ?? "percent");
  const [value, set_value] = useState(item ? amount_text(item.discount_type, item.value) : "");
  const [valid_from, set_valid_from] = useState(item?.valid_from ?? "");
  const [valid_to, set_valid_to] = useState(item?.valid_to ?? "");
  const [max_uses, set_max_uses] = useState(item ? String(item.max_uses) : "");
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const amount = parse_amount(type, value);
    const uses = Number(max_uses);
    const found: FieldErrors = {};
    if (code.trim() === "") found.code = "Is Required";
    if (amount === null) found.value = type === "percent" ? "Enter a Whole Number, Like 10" : "Enter an Amount Like 250.00";
    if (valid_from === "") found.valid_from = "Is Required";
    if (valid_to === "") found.valid_to = "Is Required";
    if (!Number.isInteger(uses) || uses < 1) found.max_uses = "Enter a Whole Number, 1 or More";
    set_errors(found);
    set_form_error(null);
    if (Object.keys(found).length > 0 || amount === null) return;
    set_saving(true);
    try {
      const input = { code, discount_type: type, value: amount, valid_from, valid_to, max_uses: uses };
      if (item) await admin_service.promo_codes.update(item.id, input);
      else await admin_service.promo_codes.create(input);
      toast.show(item ? "Saved" : "Added", "success");
      onSaved();
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  return (
    <FormShell title={item ? `Edit ${item.code}` : "Add Promo Code"} saving={saving} form_error={form_error} onClose={onClose} onSubmit={submit}>
      <TextField label="Code" value={code} onChange={(event: ChangeEvent<HTMLInputElement>) => set_code(event.target.value)} error={errors.code} />
      <SelectField label="Discount Type" value={type} onChange={(event) => set_type(event.target.value as AmountType)} options={TYPE_OPTIONS} />
      <TextField label={type === "percent" ? "Percent Off" : "Amount Off (PHP)"} inputMode="decimal" value={value} onChange={(event: ChangeEvent<HTMLInputElement>) => set_value(event.target.value)} error={errors.value} />
      <TextField label="Valid From" type="date" value={valid_from} onChange={(event: ChangeEvent<HTMLInputElement>) => set_valid_from(event.target.value)} error={errors.valid_from} />
      <TextField label="Valid To" type="date" value={valid_to} onChange={(event: ChangeEvent<HTMLInputElement>) => set_valid_to(event.target.value)} error={errors.valid_to} />
      <TextField label="Max Uses" inputMode="numeric" value={max_uses} onChange={(event: ChangeEvent<HTMLInputElement>) => set_max_uses(event.target.value)} error={errors.max_uses} hint={item ? `Used ${item.used_count} Times So Far` : undefined} />
    </FormShell>
  );
}

function TaxFeeSection() {
  const toast = use_toast();
  const confirm = use_confirm();
  const { status, data, error, reload } = use_async_data(admin_service.tax_fees.list);
  const [editing, set_editing] = useState<TaxFee | null | undefined>(undefined);

  const remove = async (item: TaxFee) => {
    const sure = await confirm({ title: `Delete ${item.name}?`, message: "New Bookings Stop Using It. Existing Bookings Keep What They Paid.", confirm_label: "Delete", danger: true });
    if (!sure) return;
    try {
      await admin_service.tax_fees.remove(item.id);
      toast.show(`${item.name} Deleted`, "success");
      reload();
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    }
  };

  return (
    <section className="stack" aria-labelledby="tax_fee_heading">
      <div className="page_header">
        <h2 id="tax_fee_heading">Taxes and Fees</h2>
        <Button onClick={() => set_editing(null)}><Icon name="plus" size={18} />Add Tax or Fee</Button>
      </div>
      {!data && status === "loading" ? <SkeletonLines lines={3} label="Loading Taxes and Fees" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load Taxes and Fees"} on_retry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState title="No Taxes or Fees Yet" description="Bookings Are Charged Only the Fare Until You Add Some." /> : null}
      {data && data.length > 0 ? (
        <TableWrapper label="Taxes and Fees">
          <table>
            <thead><tr><th>Name</th><th>Category</th><th className="numeric">Value</th><th>Applies To</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map((item) => (
                <tr key={item.id}>
                  <td title={item.name}>{item.name}</td>
                  <td>{title_case(item.category)}</td>
                  <td className="numeric">{show_amount(item.type, item.value)}</td>
                  <td>{title_case(item.applies_to)}</td>
                  <td>
                    <div className="table_actions">
                      <IconButton label={`Edit ${item.name}`} onClick={() => set_editing(item)}><Icon name="edit" size={18} /></IconButton>
                      <IconButton label={`Delete ${item.name}`} className="icon_danger" onClick={() => remove(item)}><Icon name="trash" size={18} /></IconButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrapper>
      ) : null}
      {editing !== undefined ? <TaxFeeForm item={editing} onClose={() => set_editing(undefined)} onSaved={() => { set_editing(undefined); reload(); }} /> : null}
    </section>
  );
}

function PromoSection() {
  const toast = use_toast();
  const confirm = use_confirm();
  const { status, data, error, reload } = use_async_data(admin_service.promo_codes.list);
  const [editing, set_editing] = useState<PromoCode | null | undefined>(undefined);

  const remove = async (item: PromoCode) => {
    const sure = await confirm({ title: `Delete ${item.code}?`, message: "Codes That Were Already Used Cannot Be Deleted.", confirm_label: "Delete", danger: true });
    if (!sure) return;
    try {
      await admin_service.promo_codes.remove(item.id);
      toast.show(`${item.code} Deleted`, "success");
      reload();
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    }
  };

  return (
    <section className="stack" aria-labelledby="promo_heading">
      <div className="page_header">
        <h2 id="promo_heading">Promo Codes</h2>
        <Button onClick={() => set_editing(null)}><Icon name="plus" size={18} />Add Promo Code</Button>
      </div>
      {!data && status === "loading" ? <SkeletonLines lines={3} label="Loading Promo Codes" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load Promo Codes"} on_retry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState title="No Promo Codes Yet" description="Add a Code to Offer a Discount." /> : null}
      {data && data.length > 0 ? (
        <TableWrapper label="Promo Codes">
          <table>
            <thead><tr><th>Code</th><th className="numeric">Discount</th><th>Valid</th><th className="numeric">Used</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.code}</strong></td>
                  <td className="numeric">{show_amount(item.discount_type, item.value)}</td>
                  <td>{item.valid_from} to {item.valid_to}</td>
                  <td className="numeric">{item.used_count} / {item.max_uses}</td>
                  <td>
                    <div className="table_actions">
                      <IconButton label={`Edit ${item.code}`} onClick={() => set_editing(item)}><Icon name="edit" size={18} /></IconButton>
                      <IconButton label={`Delete ${item.code}`} className="icon_danger" onClick={() => remove(item)}><Icon name="trash" size={18} /></IconButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrapper>
      ) : null}
      {editing !== undefined ? <PromoForm item={editing} onClose={() => set_editing(undefined)} onSaved={() => { set_editing(undefined); reload(); }} /> : null}
    </section>
  );
}

export function PricingPage() {
  return (
    <div className="stack">
      <TaxFeeSection />
      <PromoSection />
    </div>
  );
}
