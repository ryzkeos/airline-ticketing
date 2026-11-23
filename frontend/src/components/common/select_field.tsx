import { useId, type SelectHTMLAttributes } from "react";
import { Icon } from "./icon";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "children"> {
  label: string;
  options: readonly SelectOption[];
  error?: string;
  hint?: string;
}

/**
 * a select with the same floating label as TextField, and our own chevron icon instead
 * of the browser one. it always holds a value, so the label always sits on the border.
 */
export function SelectField({ label, options, error, hint, id, className, ...rest }: SelectFieldProps) {
  const generated_id = useId();
  const select_id = id ?? generated_id;
  const error_id = `${select_id}_error`;
  const hint_id = `${select_id}_hint`;
  const described_by = [error ? error_id : "", hint ? hint_id : ""].filter(Boolean).join(" ") || undefined;

  return (
    <div className="field">
      <div className={`field_control${error ? " field_has_error" : ""}`}>
        <select
          {...rest}
          id={select_id}
          className={`field_input field_select_input ${className ?? ""}`.trim()}
          aria-invalid={error ? true : undefined}
          aria-describedby={described_by}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <label htmlFor={select_id} className="field_label field_label_floated">
          {label}
        </label>
        <Icon name="chevron_down" className="field_select_icon" />
      </div>
      {error ? (
        <p id={error_id} className="field_message field_error">
          <Icon name="alert" size={16} />
          <span>{error}</span>
        </p>
      ) : null}
      {hint ? (
        <p id={hint_id} className="field_message field_hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
