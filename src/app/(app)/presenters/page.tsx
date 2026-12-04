import { redirect } from "next/navigation";

// Presenters are called Teachers now: the old address opens the Teachers page (with the same tab and month).
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  redirect(`/teachers${q ? `?${q}` : ""}`);
}
