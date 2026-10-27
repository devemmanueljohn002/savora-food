"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import PageShell from "@/components/PageShell";
import { setVendorPassword, validateSetPasswordToken } from "@/lib/savora-api";

type Phase = "validating" | "ready" | "invalid" | "saving" | "done";

function SetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [phase, setPhase] = useState<Phase>(token ? "validating" : "invalid");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState(token ? "" : "This set-password link is missing its token.");

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    validateSetPasswordToken(token)
      .then((result) => {
        if (cancelled) return;
        setEmail(result.email);
        setPhase("ready");
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(reason instanceof Error ? reason.message : "This link is invalid or has expired.");
        setPhase("invalid");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setError("");
    setPhase("saving");
    try {
      const result = await setVendorPassword({ token, password });
      setPhase("done");
      // Full navigation so the freshly set session cookies are picked up.
      window.location.assign(result.redirectTo ?? "/vendor/dashboard");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not set your password.");
      setPhase("ready");
    }
  }

  return (
    <div className="auth-wrap">
      <Image className="auth-logo" src="/savora-logo-stacked.png" alt="Savora Food" width={160} height={64} priority />
      <h1 className="auth-title">Set your password</h1>
      <p className="auth-sub">Choose a password to sign in to your vendor dashboard.</p>

      <div className="auth-card">
        {phase === "invalid" ? (
          <p className="auth-error" role="alert">
            {error || "This set-password link is invalid or has expired."}{" "}
            <Link href="/contact">Contact support</Link> for a new link.
          </p>
        ) : phase === "validating" ? (
          <p className="auth-sub" role="status">
            Checking your link…
          </p>
        ) : phase === "done" ? (
          <p className="auth-success" role="status">
            Password set. Taking you to your dashboard…
          </p>
        ) : (
          <form className="auth-form" onSubmit={submit}>
            {email && (
              <p className="auth-sub">
                Setting the password for <strong>{email}</strong>
              </p>
            )}
            <div className="auth-field">
              <label htmlFor="password">New password</label>
              <input
                id="password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div className="auth-field">
              <label htmlFor="confirm">Confirm new password</label>
              <input
                id="confirm"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
            {error && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}
            <button className="auth-submit" disabled={phase === "saving"}>
              {phase === "saving" ? "Please wait..." : "Set password & continue"}
            </button>
          </form>
        )}

        <div className="auth-links">
          <Link href="/auth">Back to sign in</Link>
        </div>
      </div>

      <p className="auth-note">
        <ShieldCheck className="auth-note-ico" aria-hidden="true" />
        This link can only be used once.
      </p>
    </div>
  );
}

export default function SetPasswordPage() {
  return (
    <PageShell>
      <Suspense>
        <SetPasswordForm />
      </Suspense>
    </PageShell>
  );
}
