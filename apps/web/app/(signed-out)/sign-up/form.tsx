"use client";

import { type FormEvent, useState } from "react";
import { Field, FormError } from "@/components/field";
import { authClient } from "@/lib/auth-client";

const MIN_PASSWORD = 10;

export function SignUpForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")),
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    if (!error) {
      window.location.assign("/library");
      return;
    }
    setBusy(false);
    if (error.code?.startsWith("USER_ALREADY_EXISTS")) setError("That email already has an account. Sign in instead.");
    else if (error.status === 429) setError("Too many attempts. Please try again in an hour.");
    else setError("Could not create the account right now. Please try again.");
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Name" name="name" autoComplete="name" maxLength={100} required />
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD}
        maxLength={128}
        hint={`At least ${MIN_PASSWORD} characters. It can't be reset yet, so keep it somewhere safe.`}
        required
      />
      <FormError message={error} />
      <button className="button-primary w-full" disabled={busy}>
        {busy ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
