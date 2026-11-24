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
      <p>This is a school project. No real payment is made. Use a card like 4242 4242 4242 4242 with any future expiry. A card ending in 0002 is declined, to try the failed path.</p>
      <SelectField label="Payment Method" value={value.method} onChange={(event) => on_change({ method: event.target.value as PaymentForm["method"] })} options={[{ value: "card", label: "Card" }, { value: "e_wallet", label: "E-Wallet (Simulated)" }]} />
      {value.method === "card" ? (
        <div className="form_grid">
          {text("card_name", "Name on Card", { autoComplete: "cc-name" })}
          {text("card_number", "Card Number", { inputMode: "numeric", autoComplete: "cc-number" })}
          {text("card_expiry", "Expiry (MM/YY)", { autoComplete: "cc-exp" })}
          {text("card_cvv", "CVV", { inputMode: "numeric", autoComplete: "cc-csc" })}
        </div>
      ) : null}
    </div>
  );
}
