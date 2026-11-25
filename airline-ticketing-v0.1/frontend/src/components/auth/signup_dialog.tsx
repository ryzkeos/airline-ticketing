import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Banner } from "../common/banner";
import { Button } from "../common/button";
import { Modal } from "../common/modal";
import { TextField } from "../common/text_field";
import { use_toast } from "../common/toast_provider";
import { error_message_from, field_errors_from, required_errors, type FieldErrors } from "../../shared/utils/form_utils";
import { use_auth } from "../../state/auth_context";
import { AuthSubtext } from "./auth_card";

const LABELS = {
  first_name: "First Name",
  last_name: "Last Name",
  email: "Email",
  phone: "Phone",
  address: "Address",
  password: "Password",
  confirm_password: "Re-Enter Password",
};
type FieldName = keyof typeof LABELS;

const PASSWORD_RULES = ["Use at Least 8 Characters", "Include at Least One Letter and One Number", "Use No More Than 72 Characters", "Type the Same Password Again in the Next Field"];

/** the sign up form in the same dialog style as the login. the fields only show errors under them. */
export function SignupDialog({ onClose }: { onClose: () => void }) {
  const { signup } = use_auth();
  const toast = use_toast();
  const [values, set_values] = useState<Record<FieldName, string>>({ first_name: "", last_name: "", email: "", phone: "", address: "", password: "", confirm_password: "" });
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [submitting, set_submitting] = useState(false);
  const [help_open, set_help_open] = useState(false);

  const change = (name: FieldName) => (event: ChangeEvent<HTMLInputElement>) =>
    set_values((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const problems: FieldErrors = required_errors(values, LABELS);
    if (!problems.confirm_password && values.password !== values.confirm_password) problems.confirm_password = "Passwords Do Not Match";
    set_errors(problems);
    set_form_error(null);
    if (Object.keys(problems).length > 0) return;

    set_submitting(true);
    try {
      const { confirm_password: _confirm, ...account } = values;
      const created = await signup({ ...account, email: account.email.trim() });
      toast.show(`Welcome, ${created.first_name}. Your Account Is Ready.`, "success");
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_submitting(false);
    }
  };

  const field = (name: FieldName) => ({ label: LABELS[name], value: values[name], onChange: change(name), error: errors[name] });

  return (
    <>
      <Modal open title="Airline Ticketing" onClose={onClose} blur centered>
        <AuthSubtext>Create Your Account</AuthSubtext>
        <form className="auth_form" onSubmit={submit} noValidate>
          {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
          <div className="field_row">
            <TextField {...field("first_name")} autoComplete="given-name" />
            <TextField {...field("last_name")} autoComplete="family-name" />
          </div>
          <TextField {...field("email")} type="email" autoComplete="email" />
          <TextField {...field("phone")} type="tel" autoComplete="tel" />
          <TextField {...field("address")} autoComplete="street-address" />
          <TextField {...field("password")} reveal autoComplete="new-password" on_help={() => set_help_open(true)} help_label="Password Help" />
          <TextField {...field("confirm_password")} reveal autoComplete="new-password" on_help={() => set_help_open(true)} help_label="Password Help" />
          <Button type="submit" block loading={submitting}>
            Sign Up
          </Button>
          <p className="auth_switch">
            Already Have an Account? <Link to="/login">Log In</Link>
          </p>
        </form>
      </Modal>
      {help_open ? (
        <Modal open title="Password Help" onClose={() => set_help_open(false)} blur centered footer={<Button onClick={() => set_help_open(false)}>Got It</Button>}>
          <ul className="help_list">
            {PASSWORD_RULES.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </Modal>
      ) : null}
    </>
  );
}
