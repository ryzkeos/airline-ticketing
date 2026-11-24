import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Banner } from "../components/common/banner";
import { Button } from "../components/common/button";
import { SkeletonLines } from "../components/common/skeleton";
import { EmptyState, ErrorState } from "../components/common/state_blocks";
import { TextField } from "../components/common/text_field";
import { use_toast } from "../components/common/toast_provider";
import { auth_service } from "../services/auth_service";
import { error_message_from, field_errors_from, required_errors, type FieldErrors } from "../shared/utils/form_utils";

type FeatureState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; enabled: boolean };

/**
 * PASSWORD RESET: DRAFT STUB. NOT SECURE.
 * the backend keeps it switched off by default. while it is on, the reset token is shown
 * on this screen instead of being emailed, which means anyone can reset any account.
 * it is here so the screen and routes exist and can be upgraded later.
 */
export function PasswordResetPage() {
  const toast = use_toast();
  const [feature, set_feature] = useState<FeatureState>({ status: "loading" });
  const [email, set_email] = useState("");
  const [token, set_token] = useState("");
  const [new_password, set_new_password] = useState("");
  const [errors, set_errors] = useState<FieldErrors>({});
  const [form_error, set_form_error] = useState<string | null>(null);
  const [busy, set_busy] = useState(false);
  const [done, set_done] = useState(false);

  const load_feature = useCallback(() => {
    set_feature({ status: "loading" });
    auth_service
      .features()
      .then((features) => set_feature({ status: "ready", enabled: features.password_reset }))
      .catch((caught: unknown) => set_feature({ status: "error", message: error_message_from(caught) }));
  }, []);

  useEffect(load_feature, [load_feature]);

  if (feature.status === "loading") return <SkeletonLines lines={4} label="Loading" />;
  if (feature.status === "error") {
    return <ErrorState message={feature.message} on_retry={load_feature} />;
  }
  if (!feature.enabled) {
    return (
      <EmptyState
        icon="info"
        title="Password Reset Is Not Available"
        description="This Feature Is Still a Draft and Is Switched Off. Ask an Administrator for Help With Your Account."
        action={
          <Link to="/login" className="btn btn_secondary">
            Back to Log In
          </Link>
        }
      />
    );
  }

  const request_token = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const missing = required_errors({ email }, { email: "Email" });
    set_errors(missing);
    set_form_error(null);
    if (Object.keys(missing).length > 0) return;
    set_busy(true);
    try {
      const result = await auth_service.request_password_reset(email.trim());
      set_token(result.insecure_demo_token);
      toast.show("Draft Only: the Reset Token Was Filled in Below", "info");
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_busy(false);
    }
  };

  const confirm_reset = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const missing = required_errors({ token, new_password }, { token: "Reset Token", new_password: "New Password" });
    set_errors(missing);
    set_form_error(null);
    if (Object.keys(missing).length > 0) return;
    set_busy(true);
    try {
      await auth_service.confirm_password_reset(token.trim(), new_password);
      set_done(true);
      toast.show("Password Changed. You Can Log in Now.", "success");
    } catch (caught) {
      set_errors(field_errors_from(caught));
      set_form_error(error_message_from(caught));
    } finally {
      set_busy(false);
    }
  };

  if (done) {
    return (
      <EmptyState
        icon="check_circle"
        title="Password Changed"
        action={
          <Link to="/login" className="btn btn_primary">
            Log In
          </Link>
        }
      />
    );
  }

  return (
    <div className="page_narrow stack" style={{ marginInline: "auto" }}>
      <h1>Reset Password</h1>
      <Banner kind="warning">Draft Only and NOT Secure. Do Not Use It With Real Accounts.</Banner>
      {form_error ? <Banner kind="danger">{form_error}</Banner> : null}

      <form className="card" onSubmit={request_token} noValidate aria-labelledby="reset_step_one">
        <h2 id="reset_step_one" className="card_title">
          Step 1: Ask for a Token
        </h2>
        <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(event: ChangeEvent<HTMLInputElement>) => set_email(event.target.value)} error={errors.email} />
        <Button type="submit" variant="secondary" loading={busy}>
          Get Token
        </Button>
      </form>

      <form className="card" onSubmit={confirm_reset} noValidate aria-labelledby="reset_step_two">
        <h2 id="reset_step_two" className="card_title">
          Step 2: Choose a New Password
        </h2>
        <TextField label="Reset Token" value={token} onChange={(event: ChangeEvent<HTMLInputElement>) => set_token(event.target.value)} error={errors.token} />
        <TextField label="New Password" reveal autoComplete="new-password" value={new_password} onChange={(event: ChangeEvent<HTMLInputElement>) => set_new_password(event.target.value)} error={errors.new_password} hint="At Least 8 Characters, With a Letter and a Number" />
        <Button type="submit" loading={busy}>
          Change Password
        </Button>
      </form>
    </div>
  );
}
