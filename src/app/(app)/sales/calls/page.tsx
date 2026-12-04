import Link from "next/link";
import { redirect } from "next/navigation";
import { requireViewer } from "@/server/auth";
import { PageHeader } from "@/components/app/primitives";
import { cn } from "@/lib/utils";
import * as sc from "@/server/sales-calls";
import { AgentClient } from "./agent-client";
import { ManageClient } from "./manage-client";
import { DashboardClient } from "./dashboard-client";
import { SetupClient } from "./setup-client";

export const metadata = { title: "Parent calls" };

const TABS = [
  { key: "list", label: "My calls" },
  { key: "manage", label: "Operations" },
  { key: "dashboard", label: "Dashboard" },
  { key: "setup", label: "Call form" },
] as const;
type Tab = (typeof TABS)[number]["key"];
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

// Daily Parent Call Tracker: agents' lists (My calls), Operations (import, assign, rebalance, Unpicked), the
// dashboard, and Admin's call form. Each tab only for those allowed; the server checks every action again.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await requireViewer();
  if (!sc.seesCalls(viewer)) redirect("/dashboard?denied=permission");
  const sp = await searchParams;
  const allowed: Record<Tab, boolean> = { list: sc.canLogCalls(viewer), manage: sc.canManageCalls(viewer), dashboard: sc.canCallDashboard(viewer) || sc.canManageCalls(viewer), setup: sc.canSetupCalls(viewer) };
  const tabs = TABS.filter((t) => allowed[t.key]);
  const tab: Tab = tabs.find((t) => t.key === sp.tab)?.key ?? tabs[0].key;
  const cfg = await sc.callConfig();

  let body: React.ReactNode = null;
  if (tab === "list") {
    const scope = (["today", "open", "followups", "unpicked", "closed", "all"].includes(sp.scope ?? "") ? sp.scope : "today") as sc.ListScope;
    const date = isDate(sp.date) ? sp.date! : null;
    body = <AgentClient cfg={cfg} layout={await sc.myCallLayout(viewer, cfg)} contacts={await sc.myCalls(viewer, { scope, date })} scope={scope} date={date} />;
  } else if (tab === "manage") {
    body = <ManageClient batches={await sc.batches(viewer)} agents={await sc.callAgents()} unpicked={await sc.unpickedList(viewer, {})} section={sp.section ?? null} />;
  } else if (tab === "dashboard") {
    // Without dates: the last 30 days.
    const today = sc.callToday();
    const noFilter = !sp.from && !sp.to && !sp.batch;
    const filters: sc.CallFilters = {
      from: isDate(sp.from) ? sp.from : noFilter ? new Date(Date.parse(`${today}T12:00:00Z`) - 29 * 864e5).toISOString().slice(0, 10) : null,
      to: isDate(sp.to) ? sp.to : null,
      batchId: sp.batch || null,
      agentId: sp.agent || null,
      grade: sp.grade || null,
      registeredAs: sp.reg === "parent" || sp.reg === "student" ? sp.reg : null,
    };
    const people = (await sc.callAgents()).map((a) => ({ id: a.id, name: a.name }));
    body = <DashboardClient data={(await sc.callDashboard(viewer, filters)) as never} filters={filters} batches={await sc.batches(viewer)} agents={people} />;
  } else body = <SetupClient config={cfg} />;

  return (
    <div className="space-y-3">
      <PageHeader
        title="Parent calls"
        description="The Daily Parent Call Tracker: Operations imports the students and parents exported from the CMS and shares them between the sales agents; agents call and log each call; the dashboard shows how it goes."
      />
      {tabs.length > 1 && (
        <nav className="flex flex-wrap gap-1 border-b" aria-label="Parent calls">
          {tabs.map((t) => (
            <Link key={t.key} href={`/sales/calls?tab=${t.key}`} className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === t.key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")} data-calls-tab={t.key}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}
      {body}
    </div>
  );
}
