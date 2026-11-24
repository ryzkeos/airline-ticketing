import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { TextField } from "../components/common/text_field";
import { use_toast } from "../components/common/toast_provider";
import { safe_path } from "../routes/require_auth";
import { error_message_from, field_errors_from, required_errors, type FieldErrors } from "../shared/utils/form_utils";
import { use_auth } from "../state/auth_context";

export function LoginPage() {
  const { user, login } = use_auth();
  const toast = use_toast();
  const location = useLocation();
  const from = safe_path((location.state as { from?: unknown } | null)?.from);

  const [values, set_values] = useState({ email: "", password: "" });
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [submitting, set_submitting] = useState(false);

  if (user) return <Navigate to={from} replace />;

  const change = (name: keyof typeof values) => (event: ChangeEvent<HTMLInputElement>) =>
    set_values((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const missing = required_errors(values, { email: "email", password: "password" });
    set_errors(missing);
    set_form_error(null);
    if (Object.keys(missing).length > 0) return;

    set_submitting(true);
    try {
      const logged_in = await login(values.email.trim(), values.password);
      toast.show(`welcome back, ${logged_in.first_name}`, "success");
    } catch (caught) {
      // the typed values stay in place so nothing has to be typed again
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_submitting(false);
    }
  };

  return (
    <div className="page_narrow" style={{ marginInline: "auto" }}>
      <form className="card" onSubmit={submit} noValidate aria-labelledby="login_title">
        <h1 id="login_title" className="card_title">
          log in
        </h1>
        {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
        <TextField label="email" type="email" autoComplete="email" value={values.email} onChange={change("email")} error={errors.email} />
        <TextField label="password" reveal autoComplete="current-password" value={values.password} onChange={change("password")} error={errors.password} />
        <Button type="submit" block loading={submitting}>
          log in
        </Button>
        <p style={{ marginTop: "var(--space_4)" }}>
          new here? <Link to="/signup">create an account</Link>. forgot your password? <Link to="/password_reset">reset it</Link>.
        </p>
      </form>
    </div>
  );
}
