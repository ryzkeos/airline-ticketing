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
    <div className="page_narrow" style={{ marginInline: "auto" }}>
      <form className="card" onSubmit={submit} noValidate aria-labelledby="login_title">
        <h1 id="login_title" className="card_title">
          Log In
        </h1>
        {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
        <TextField label="Email" type="email" autoComplete="email" value={values.email} onChange={change("email")} error={errors.email} />
        <TextField label="Password" reveal autoComplete="current-password" value={values.password} onChange={change("password")} error={errors.password} />
        <Button type="submit" block loading={submitting}>
          Log In
        </Button>
        <p style={{ marginTop: "var(--space_4)" }}>
          New Here? <Link to="/signup">Create an Account</Link>. Forgot Your Password? <Link to="/password_reset">Reset It</Link>.
        </p>
      </form>
    </div>
  );
}
