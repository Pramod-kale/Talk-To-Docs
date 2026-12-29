import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/api";
import { DeleteAccount } from "./delete-account";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await getCurrentUser();
  const row = "flex gap-6 px-5 py-3.5";
  return (
    <>
      <dl className="card divide-y divide-line">
        <div className={row}>
          <dt className="w-16 shrink-0 text-quiet">Name</dt>
          <dd className="min-w-0 break-words">{user.name}</dd>
        </div>
        <div className={row}>
          <dt className="w-16 shrink-0 text-quiet">Email</dt>
          <dd className="min-w-0 break-words">{user.email}</dd>
        </div>
      </dl>
      <DeleteAccount />
    </>
  );
}
