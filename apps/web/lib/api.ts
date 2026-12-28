import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

/** Calls the API as the person viewing the page. Sends them to sign in if their session has ended. */
export async function api<T>(path: string): Promise<T> {
  const cookie = (await headers()).get("cookie") ?? "";
  const res = await fetch(`${apiUrl}/api${path}`, { headers: { cookie }, cache: "no-store" });
  if (res.status === 401) redirect("/sign-in");
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`The API answered ${res.status} for ${path}`);
  return res.json() as Promise<T>;
}

export interface CurrentUser {
  name: string;
  email: string;
}

export async function getCurrentUser(): Promise<CurrentUser> {
  const session = await api<{ user: CurrentUser } | null>("/auth/get-session");
  if (!session) redirect("/sign-in");
  return session.user;
}
