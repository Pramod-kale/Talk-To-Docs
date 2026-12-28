import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/api";
import { DeleteAccount } from "./delete-account";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await getCurrentUser();
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Account</h1>
      <dl className="mb-10 space-y-3">
        <div>
          <dt className="text-sm text-quiet">Name</dt>
          <dd className="break-words">{user.name}</dd>
        </div>
        <div>
          <dt className="text-sm text-quiet">Email</dt>
          <dd className="break-words">{user.email}</dd>
        </div>
      </dl>
      <DeleteAccount />
    </>
  );
}
