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

/** the login form in a dialog over a blurred page. the title, button and links are centered. */
export function LoginDialog({ onClose }: { onClose: () => void }) {
  const { login } = use_auth();
  const toast = use_toast();
  const [values, set_values] = useState({ email: "", password: "" });
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [submitting, set_submitting] = useState(false);

  const change = (name: keyof typeof values) => (event: ChangeEvent<HTMLInputElement>) =>
    set_values((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const missing = required_errors(values, { email: "Email", password: "Password" });
    set_errors(missing);
    set_form_error(null);
    if (Object.keys(missing).length > 0) return;

    set_submitting(true);
    try {
      const logged_in = await login(values.email.trim(), values.password);
      toast.show(`Welcome Back, ${logged_in.first_name}`, "success");
    } catch (caught) {
      // the typed values stay in place so nothing has to be typed again
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_submitting(false);
    }
  };

  return (
    <Modal open title="Airline Ticketing" onClose={onClose} blur centered>
      <AuthSubtext>Login To Your Account</AuthSubtext>
      <form className="auth_form" onSubmit={submit} noValidate>
        {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
        <TextField label="Email" type="email" autoComplete="email" value={values.email} onChange={change("email")} error={errors.email} />
        <TextField label="Password" reveal autoComplete="current-password" value={values.password} onChange={change("password")} error={errors.password} />
        <Button type="submit" block loading={submitting}>
          Log In
        </Button>
        <p className="auth_switch">
          Don't Have an Account? <Link to="/signup">Sign Up</Link>
        </p>
      </form>
    </Modal>
  );
}
