import { useState, type ChangeEvent, type FormEvent } from "react";
import { Banner } from "../../components/common/banner";
import { Button } from "../../components/common/button";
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
import { format_money } from "../../shared/utils/format_utils";
import type { AmountType, PromoCode, TaxFee } from "../../types/flight_types";

const TYPE_OPTIONS = [
  { value: "percent", label: "percent" },
  { value: "fixed", label: "fixed amount (PHP)" },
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
          <Button variant="secondary" onClick={onClose}>cancel</Button>
          <Button type="submit" loading={saving}>save</Button>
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
    if (name.trim() === "") found.name = "is required";
    if (amount === null) found.value = type === "percent" ? "enter a whole number, like 12" : "enter an amount like 250.00";
    set_errors(found);
    set_form_error(null);
    if (Object.keys(found).length > 0 || amount === null) return;
    set_saving(true);
    try {
      const input = { name, category: category as TaxFee["category"], type, value: amount, applies_to: applies_to as TaxFee["applies_to"] };
      if (item) await admin_service.tax_fees.update(item.id, input);
      else await admin_service.tax_fees.create(input);
      toast.show(item ? "saved" : "added", "success");
      onSaved();
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  return (
    <FormShell title={item ? "edit tax or fee" : "add tax or fee"} saving={saving} form_error={form_error} onClose={onClose} onSubmit={submit}>
      <TextField label="name" value={name} onChange={(event: ChangeEvent<HTMLInputElement>) => set_name(event.target.value)} error={errors.name} />
      <SelectField label="category" value={category} onChange={(event) => set_category(event.target.value)} options={[{ value: "tax", label: "tax" }, { value: "fee", label: "fee" }]} />
      <SelectField label="type" value={type} onChange={(event) => set_type(event.target.value as AmountType)} options={TYPE_OPTIONS} />
      <TextField label={type === "percent" ? "percent" : "amount (PHP)"} inputMode="decimal" value={value} onChange={(event: ChangeEvent<HTMLInputElement>) => set_value(event.target.value)} error={errors.value} />
      <SelectField
        label="applies to"
        value={applies_to}
        onChange={(event) => set_applies_to(event.target.value)}
        options={[{ value: "fare", label: "fare" }, { value: "total", label: "total" }, { value: "per_passenger", label: "per passenger" }]}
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
    if (code.trim() === "") found.code = "is required";
    if (amount === null) found.value = type === "percent" ? "enter a whole number, like 10" : "enter an amount like 250.00";
    if (valid_from === "") found.valid_from = "is required";
    if (valid_to === "") found.valid_to = "is required";
    if (!Number.isInteger(uses) || uses < 1) found.max_uses = "enter a whole number, 1 or more";
    set_errors(found);
    set_form_error(null);
    if (Object.keys(found).length > 0 || amount === null) return;
    set_saving(true);
    try {
      const input = { code, discount_type: type, value: amount, valid_from, valid_to, max_uses: uses };
      if (item) await admin_service.promo_codes.update(item.id, input);
      else await admin_service.promo_codes.create(input);
      toast.show(item ? "saved" : "added", "success");
      onSaved();
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  return (
    <FormShell title={item ? `edit ${item.code}` : "add promo code"} saving={saving} form_error={form_error} onClose={onClose} onSubmit={submit}>
      <TextField label="code" value={code} onChange={(event: ChangeEvent<HTMLInputElement>) => set_code(event.target.value)} error={errors.code} />
      <SelectField label="discount type" value={type} onChange={(event) => set_type(event.target.value as AmountType)} options={TYPE_OPTIONS} />
      <TextField label={type === "percent" ? "percent off" : "amount off (PHP)"} inputMode="decimal" value={value} onChange={(event: ChangeEvent<HTMLInputElement>) => set_value(event.target.value)} error={errors.value} />
      <TextField label="valid from" type="date" value={valid_from} onChange={(event: ChangeEvent<HTMLInputElement>) => set_valid_from(event.target.value)} error={errors.valid_from} />
      <TextField label="valid to" type="date" value={valid_to} onChange={(event: ChangeEvent<HTMLInputElement>) => set_valid_to(event.target.value)} error={errors.valid_to} />
      <TextField label="max uses" inputMode="numeric" value={max_uses} onChange={(event: ChangeEvent<HTMLInputElement>) => set_max_uses(event.target.value)} error={errors.max_uses} hint={item ? `used ${item.used_count} times so far` : undefined} />
    </FormShell>
  );
}

function TaxFeeSection() {
  const toast = use_toast();
  const confirm = use_confirm();
  const { status, data, error, reload } = use_async_data(admin_service.tax_fees.list);
  const [editing, set_editing] = useState<TaxFee | null | undefined>(undefined);

  const remove = async (item: TaxFee) => {
    const sure = await confirm({ title: `delete ${item.name}?`, message: "new bookings stop using it. existing bookings keep what they paid.", confirm_label: "delete", danger: true });
    if (!sure) return;
    try {
      await admin_service.tax_fees.remove(item.id);
      toast.show(`${item.name} deleted`, "success");
      reload();
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    }
  };

  return (
    <section className="stack" aria-labelledby="tax_fee_heading">
      <div className="page_header">
        <h2 id="tax_fee_heading">taxes and fees</h2>
        <Button onClick={() => set_editing(null)}><Icon name="plus" size={18} />add tax or fee</Button>
      </div>
      {!data && status === "loading" ? <SkeletonLines lines={3} label="loading taxes and fees" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "could not load taxes and fees"} on_retry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState title="no taxes or fees yet" description="bookings are charged only the fare until you add some." /> : null}
      {data && data.length > 0 ? (
        <TableWrapper label="taxes and fees">
          <table>
            <thead><tr><th>name</th><th>category</th><th className="numeric">value</th><th>applies to</th><th>actions</th></tr></thead>
            <tbody>
              {data.map((item) => (
                <tr key={item.id}>
                  <td title={item.name}>{item.name}</td>
                  <td>{item.category}</td>
                  <td className="numeric">{show_amount(item.type, item.value)}</td>
                  <td>{item.applies_to.replace("_", " ")}</td>
                  <td>
                    <div className="table_actions">
                      <Button variant="secondary" onClick={() => set_editing(item)} aria-label={`edit ${item.name}`}>edit</Button>
                      <Button variant="ghost" onClick={() => remove(item)} aria-label={`delete ${item.name}`}>delete</Button>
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
    const sure = await confirm({ title: `delete ${item.code}?`, message: "codes that were already used cannot be deleted.", confirm_label: "delete", danger: true });
    if (!sure) return;
    try {
      await admin_service.promo_codes.remove(item.id);
      toast.show(`${item.code} deleted`, "success");
      reload();
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    }
  };

  return (
    <section className="stack" aria-labelledby="promo_heading">
      <div className="page_header">
        <h2 id="promo_heading">promo codes</h2>
        <Button onClick={() => set_editing(null)}><Icon name="plus" size={18} />add promo code</Button>
      </div>
      {!data && status === "loading" ? <SkeletonLines lines={3} label="loading promo codes" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "could not load promo codes"} on_retry={reload} /> : null}
      {data && data.length === 0 ? <EmptyState title="no promo codes yet" description="add a code to offer a discount." /> : null}
      {data && data.length > 0 ? (
        <TableWrapper label="promo codes">
          <table>
            <thead><tr><th>code</th><th className="numeric">discount</th><th>valid</th><th className="numeric">used</th><th>actions</th></tr></thead>
            <tbody>
              {data.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.code}</strong></td>
                  <td className="numeric">{show_amount(item.discount_type, item.value)}</td>
                  <td>{item.valid_from} to {item.valid_to}</td>
                  <td className="numeric">{item.used_count} / {item.max_uses}</td>
                  <td>
                    <div className="table_actions">
                      <Button variant="secondary" onClick={() => set_editing(item)} aria-label={`edit ${item.code}`}>edit</Button>
                      <Button variant="ghost" onClick={() => remove(item)} aria-label={`delete ${item.code}`}>delete</Button>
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
