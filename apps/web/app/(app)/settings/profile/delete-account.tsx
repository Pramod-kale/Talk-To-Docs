"use client";

import { type FormEvent, useState } from "react";
import { Field, FormError } from "@/components/field";
import { authClient } from "@/lib/auth-client";

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    setBusy(true);
    setError("");
    const { error } = await authClient.deleteUser({ password });
    if (!error) {
      window.location.assign("/sign-up");
      return;
    }
    setBusy(false);
    if (error.code === "INVALID_PASSWORD") setError("That password is not right. Nothing was deleted.");
    else if (error.status === 429) setError("Too many attempts. Please try again in 15 minutes.");
    else setError("Could not delete the account right now. Please try again.");
  }

  return (
    <section aria-labelledby="delete-heading" className="card p-5">
      <h2 id="delete-heading" className="section-title">
        Delete account
      </h2>
      <p className="mt-0.5 mb-3.5 text-quiet">
        This removes your account and every document in it. It can&apos;t be undone.
      </p>
      {open ? (
        <form onSubmit={submit} className="max-w-md space-y-4">
          <Field
            label="Enter your password to confirm"
            name="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
          />
          <FormError message={error} />
          <div className="flex flex-wrap gap-2">
            <button className="button-danger" disabled={busy}>
              {busy ? "Deleting…" : "Delete account and documents"}
            </button>
            <button type="button" className="button-plain" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button className="button-warn" onClick={() => setOpen(true)}>
          Delete account
        </button>
      )}
    </section>
  );
}
