import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { PasswordHelpDialog } from "../components/auth/password_help_dialog";
import { Avatar } from "../components/common/avatar";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { TextField } from "../components/common/text_field";
import { use_toast } from "../components/common/toast_provider";
import { auth_service } from "../services/auth_service";
import { error_message_from, field_errors_from, required_errors, type FieldErrors } from "../shared/utils/form_utils";
import { format_date } from "../shared/utils/format_utils";
import { use_auth } from "../state/auth_context";

const PROFILE_LABELS = {
  first_name: "First Name",
  last_name: "Last Name",
  phone: "Phone",
  address: "Address",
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
      toast.show("Profile Saved", "success");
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
        Your Details
      </h2>
      {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
      <TextField label="Email" value={user?.email ?? ""} readOnly hint="Your Email Is Your Login and Cannot Be Changed Here" />
      <TextField {...field("first_name")} autoComplete="given-name" />
      <TextField {...field("last_name")} autoComplete="family-name" />
      <TextField {...field("phone")} type="tel" autoComplete="tel" />
      <TextField {...field("address")} autoComplete="street-address" />
      <div className="row_actions">
        <Button type="submit" block loading={saving}>
          Save Changes
        </Button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const toast = use_toast();
  const [values, set_values] = useState({ current_password: "", new_password: "" });
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [saving, set_saving] = useState(false);
  const [help_open, set_help_open] = useState(false);

  const change = (name: keyof typeof values) => (event: ChangeEvent<HTMLInputElement>) =>
    set_values((current) => ({ ...current, [name]: event.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const missing = required_errors(values, { current_password: "Current Password", new_password: "New Password" });
    set_errors(missing);
    set_form_error(null);
    if (Object.keys(missing).length > 0) return;

    set_saving(true);
    try {
      await auth_service.change_password(values.current_password, values.new_password);
      set_values({ current_password: "", new_password: "" });
      toast.show("Password Changed. Other Devices Were Logged Out.", "success");
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_saving(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} noValidate aria-labelledby="password_title">
      {help_open ? <PasswordHelpDialog onClose={() => set_help_open(false)} /> : null}
      <h2 id="password_title" className="card_title">
        Change Password
      </h2>
      {form_error ? <Banner kind="danger">{form_error}</Banner> : null}
      <TextField label="Current Password" reveal autoComplete="current-password" value={values.current_password} onChange={change("current_password")} error={errors.current_password} />
      <TextField label="New Password" reveal autoComplete="new-password" value={values.new_password} onChange={change("new_password")} error={errors.new_password} on_help={() => set_help_open(true)} help_label="Password Help" />
      <div className="row_actions">
        <Button type="submit" block loading={saving}>
          Change Password
        </Button>
      </div>
    </form>
  );
}

const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const PHOTO_LIMIT = 2 * 1024 * 1024;

function ProfileSummary() {
  const { user, set_user } = use_auth();
  const toast = use_toast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, set_busy] = useState<"upload" | "remove" | null>(null);
  if (!user) return null;

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    // the server checks again, this only saves a round trip
    if (!PHOTO_TYPES.includes(file.type)) {
      toast.show("Choose a Png, Jpeg or Webp Image", "error");
      return;
    }
    if (file.size > PHOTO_LIMIT) {
      toast.show("The Image Is Too Large, the Limit Is 2 MB", "error");
      return;
    }
    set_busy("upload");
    try {
      set_user(await auth_service.upload_avatar(file));
      toast.show("Profile Photo Updated", "success");
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    } finally {
      set_busy(null);
    }
  };

  const remove = async () => {
    set_busy("remove");
    try {
      set_user(await auth_service.remove_avatar());
      toast.show("Profile Photo Removed", "success");
    } catch (caught) {
      toast.show(error_message_from(caught), "error");
    } finally {
      set_busy(null);
    }
  };

  return (
    <section className="card profile_summary" aria-label="Account">
      <Avatar user={user} large />
      <div className="profile_summary_text">
        <h1>Profile</h1>
        <p>
          {user.first_name} {user.last_name}, Member Since {format_date(user.created_at)}
        </p>
        <p className="profile_photo_note">Png, Jpeg or Webp, Up to 2 MB</p>
      </div>
      <div className="row_actions row_actions_split profile_photo_actions">
        <input ref={input} type="file" accept={PHOTO_TYPES.join(",")} hidden onChange={choose} aria-label="Photo File" />
        <Button variant="secondary" loading={busy === "upload"} disabled={busy !== null} onClick={() => input.current?.click()}>
          {user.avatar_version ? "Change Photo" : "Upload Photo"}
        </Button>
        {user.avatar_version ? (
          <Button variant="ghost" loading={busy === "remove"} disabled={busy !== null} onClick={remove}>
            Remove Photo
          </Button>
        ) : null}
      </div>
    </section>
  );
}

export function ProfilePage() {
  return (
    <div className="profile_page">
      <ProfileSummary />
      <div className="profile_columns">
        <ProfileForm />
        <PasswordForm />
      </div>
    </div>
  );
}
