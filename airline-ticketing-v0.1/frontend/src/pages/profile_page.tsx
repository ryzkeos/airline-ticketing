import { useState, type ChangeEvent, type FormEvent } from "react";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { TextField } from "../components/common/text_field";
import { use_toast } from "../components/common/toast_provider";
import { auth_service } from "../services/auth_service";
import { error_message_from, field_errors_from, required_errors, type FieldErrors } from "../shared/utils/form_utils";
import { format_date } from "../shared/utils/format_utils";
import { use_auth } from "../state/auth_context";

const PROFILE_LABELS = {
  first_name: "first name",
  last_name: "last name",
  phone: "phone",
  address: "address",
};
type ProfileField = keyof typeof PROFILE_LABELS;

function ProfileForm() {
  const { user, set_user } = use_auth();
  const toast = use_toast();
  const [values, set_values] = useState<Record<ProfileField, string>>({
    first_name: user?.first_name ?? "",
    last_name: user?.last_name ?? "",
    phone: user?.phone ?? "",
    address: user?.address ?? "",
  });
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);

  const change = (name: ProfileField) => (event: ChangeEvent<HTMLInputElement>) =>
    set_values((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const missing = required_errors(values, PROFILE_LABELS);
    set_errors(missing);
    set_form_error(null);
    if (Object.keys(missing).length > 0) return;

    set_saving(true);
    try {
      set_user(await auth_service.update_profile(values));
      toast.show("profile saved", "success");
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  const field = (name: ProfileField) => ({
    label: PROFILE_LABELS[name],
    value: values[name],
    onChange: change(name),
    error: errors[name],
  });

  return (
    <form className="card" onSubmit={submit} noValidate aria-labelledby="profile_title">
      <h2 id="profile_title" className="card_title">
        your details
      </h2>
      {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
      <TextField label="email" value={user?.email ?? ""} readOnly hint="your email is your login and cannot be changed here" />
      <TextField {...field("first_name")} autoComplete="given-name" />
      <TextField {...field("last_name")} autoComplete="family-name" />
      <TextField {...field("phone")} type="tel" autoComplete="tel" />
      <TextField {...field("address")} autoComplete="street-address" />
      <Button type="submit" loading={saving}>
        save changes
      </Button>
    </form>
  );
}

function PasswordForm() {
  const toast = use_toast();
  const [values, set_values] = useState({ current_password: "", new_password: "" });
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);

  const change = (name: keyof typeof values) => (event: ChangeEvent<HTMLInputElement>) =>
    set_values((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const missing = required_errors(values, { current_password: "current password", new_password: "new password" });
    set_errors(missing);
    set_form_error(null);
    if (Object.keys(missing).length > 0) return;

    set_saving(true);
    try {
      await auth_service.change_password(values.current_password, values.new_password);
      set_values({ current_password: "", new_password: "" });
      toast.show("password changed. other devices were logged out.", "success");
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} noValidate aria-labelledby="password_title">
      <h2 id="password_title" className="card_title">
        change password
      </h2>
      {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
      <TextField label="current password" reveal autoComplete="current-password" value={values.current_password} onChange={change("current_password")} error={errors.current_password} />
      <TextField label="new password" reveal autoComplete="new-password" value={values.new_password} onChange={change("new_password")} error={errors.new_password} hint="at least 8 characters, with a letter and a number" />
      <Button type="submit" loading={saving}>
        change password
      </Button>
    </form>
  );
}

export function ProfilePage() {
  const { user } = use_auth();
  return (
    <div className="page_narrow stack" style={{ marginInline: "auto" }}>
      <div>
        <h1>profile</h1>
        <p>member since {format_date(user?.created_at)}</p>
      </div>
      <ProfileForm />
      <PasswordForm />
    </div>
  );
}
