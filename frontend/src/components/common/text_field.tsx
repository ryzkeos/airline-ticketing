import { useId, useState, type InputHTMLAttributes } from "react";
import { Icon } from "./icon";

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "placeholder"> {
  label: string;
  error?: string;
  hint?: string;
  /** adds an eye button to show or hide a password */
  reveal?: boolean;
}

/**
 * input with a floating label. the label sits inline at rest, and floats onto the top
 * border when the field is focused or filled. the placeholder is a single space, which
 * lets css tell an empty field from a filled one.
 */
export function TextField({ label, error, hint, reveal = false, className, id, type = "text", ...rest }: TextFieldProps) {
  const generated_id = useId();
  const input_id = id ?? generated_id;
  const error_id = `${input_id}_error`;
  const hint_id = `${input_id}_hint`;
  const [shown, set_shown] = useState(false);

  const described_by = [error ? error_id : "", hint ? hint_id : ""].filter(Boolean).join(" ") || undefined;
  // a field with the eye button is always a password field, hidden until the button is pressed
  const input_type = reveal ? (shown ? "text" : "password") : type;

  return (
    <div className="field">
      <div className={`field_control${error ? " field_has_error" : ""}`}>
        <input
          {...rest}
          id={input_id}
          type={input_type}
          placeholder=" "
          className={`field_input${reveal ? " field_input_has_icon" : ""} ${className ?? ""}`.trim()}
          aria-invalid={error ? true : undefined}
          aria-describedby={described_by}
        />
        <label htmlFor={input_id} className="field_label">
          {label}
        </label>
        {reveal ? (
          <button
            type="button"
            className="field_icon_button"
            aria-label={shown ? "Hide Password" : "Show Password"}
            aria-pressed={shown}
            onClick={() => set_shown((value) => !value)}
          >
            <Icon name={shown ? "eye_off" : "eye"} />
          </button>
        ) : null}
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
