import { useState, type ChangeEvent, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { TextField } from "../components/common/text_field";
import { use_toast } from "../components/common/toast_provider";
import { error_message_from, field_errors_from, required_errors, type FieldErrors } from "../shared/utils/form_utils";
import { use_auth } from "../state/auth_context";

const LABELS = {
  first_name: "First Name",
  last_name: "Last Name",
  email: "Email",
  phone: "Phone",
  address: "Address",
  password: "Password",
};

type FieldName = keyof typeof LABELS;

export function SignupPage() {
  const { user, signup } = use_auth();
  const toast = use_toast();
  const [values, set_values] = useState<Record<FieldName, string>>({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    address: "",
    password: "",
  });
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [submitting, set_submitting] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const change = (name: FieldName) => (event: ChangeEvent<HTMLInputElement>) =>
    set_values((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const missing = required_errors(values, LABELS);
    set_errors(missing);
    set_form_error(null);
    if (Object.keys(missing).length > 0) return;

    set_submitting(true);
    try {
      const created = await signup({ ...values, email: values.email.trim() });
      toast.show(`Welcome, ${created.first_name}. Your Account Is Ready.`, "success");
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_submitting(false);
    }
  };

  const field = (name: FieldName) => ({
    label: LABELS[name],
    value: values[name],
    onChange: change(name),
    error: errors[name],
  });

  return (
    <div className="page_narrow" style={{ marginInline: "auto" }}>
      <form className="card" onSubmit={submit} noValidate aria-labelledby="signup_title">
        <h1 id="signup_title" className="card_title">
          Create an Account
        </h1>
        {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
        <TextField {...field("first_name")} autoComplete="given-name" />
        <TextField {...field("last_name")} autoComplete="family-name" />
        <TextField {...field("email")} type="email" autoComplete="email" />
        <TextField {...field("phone")} type="tel" autoComplete="tel" />
        <TextField {...field("address")} autoComplete="street-address" />
        <TextField {...field("password")} reveal autoComplete="new-password" hint="At Least 8 Characters, With a Letter and a Number" />
        <Button type="submit" block loading={submitting}>
          Sign Up
        </Button>
        <p style={{ marginTop: "var(--space_4)" }}>
          Already Have an Account? <Link to="/login">Log In</Link>.
        </p>
      </form>
    </div>
  );
}
