"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const [failed, setFailed] = useState(false);

  async function signOut() {
    const { error } = await authClient.signOut();
    if (error) setFailed(true);
    else window.location.assign("/sign-in");
  }

  return (
    <div className="ml-auto flex items-center gap-3">
      {failed && (
        <p role="alert" className="text-sm text-danger">
          Could not sign out. Try again.
        </p>
      )}
      <button onClick={signOut} className="min-h-11 cursor-pointer text-quiet hover:text-ink">
        Sign out
      </button>
    </div>
  );
}
