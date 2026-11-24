import type { ChangeEvent } from "react";
import { SelectField } from "../common/select_field";
import { TextField } from "../common/text_field";
import type { FieldErrors } from "../../shared/utils/form_utils";

export interface PaymentForm {
  method: "card" | "e_wallet";
  card_name: string;
  card_number: string;
  card_expiry: string;
  card_cvv: string;
}

export const EMPTY_PAYMENT: PaymentForm = { method: "card", card_name: "", card_number: "", card_expiry: "", card_cvv: "" };

/** the pretend payment form. the card number is never stored by the backend. */
export function PaymentFields({ value, errors, on_change }: { value: PaymentForm; errors: FieldErrors; on_change: (patch: Partial<PaymentForm>) => void }) {
  const text = (field: keyof PaymentForm, label: string, extra: Record<string, unknown> = {}) => (
    <TextField label={label} value={value[field]} onChange={(event: ChangeEvent<HTMLInputElement>) => on_change({ [field]: event.target.value })} error={errors[`payment.${field}`]} {...extra} />
  );
  return (
    <div className="stack">
      <p>this is a school project. no real payment is made. use a card like 4242 4242 4242 4242 with any future expiry. a card ending in 0002 is declined, to try the failed path.</p>
      <SelectField label="payment method" value={value.method} onChange={(event) => on_change({ method: event.target.value as PaymentForm["method"] })} options={[{ value: "card", label: "card" }, { value: "e_wallet", label: "e-wallet (simulated)" }]} />
      {value.method === "card" ? (
        <div className="form_grid">
          {text("card_name", "name on card", { autoComplete: "cc-name" })}
          {text("card_number", "card number", { inputMode: "numeric", autoComplete: "cc-number" })}
          {text("card_expiry", "expiry (MM/YY)", { autoComplete: "cc-exp" })}
          {text("card_cvv", "cvv", { inputMode: "numeric", autoComplete: "cc-csc" })}
        </div>
      ) : null}
    </div>
  );
}
