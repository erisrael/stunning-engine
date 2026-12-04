import Link from "next/link";
import { redirect } from "next/navigation";
import { requireViewer } from "@/server/auth";
import { can } from "@/server/users";
import { canAssignPresenters, canPresenters, listPresenters, presenterConfig, seesPresenters, statements } from "@/server/presenters";
import { gradeSubjectOptions, recordingRows, teacherReport, teachingAll } from "@/server/teacher-recordings";
import { PageHeader } from "@/components/app/primitives";
import { cn } from "@/lib/utils";
import { PresentersClient } from "./teachers-client";
import { MapRecordings, RecordingsReport } from "./recordings-client";

export const metadata = { title: "Teachers" };
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

// Teachers (the presenters): the people on camera with their grades and courses, releases and fees; their
// recordings (report); mapping past recordings to them (read only for production).
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await requireViewer();
  const manage = canPresenters(viewer);
  const view = seesPresenters(viewer);
  const finance = can(viewer, "finance.access");
  // Fees stay with HR, Admin and Finance (people who only register or assign teachers do not see them).
  const fees = can(viewer, "users.manage") || can(viewer, "hr.access");
  if (!view && !finance) redirect("/dashboard?denied=permission");
  const sp = await searchParams;
  const tabs = [
    ...(view ? [{ key: "people", label: "Teachers" }, { key: "recordings", label: "Recordings" }, { key: "map", label: "Map recordings" }] : []),
    ...(fees || finance ? [{ key: "fees", label: "Fees" }] : []),
  ];
  const tab = tabs.find((t) => t.key === sp.tab)?.key ?? tabs[0].key;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : new Date().toISOString().slice(0, 7);
  const presenters = view ? await listPresenters(viewer) : [];
  const options = view ? await gradeSubjectOptions() : null;
  const teacherList = presenters.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name }));

  let body: React.ReactNode;
  if (tab === "recordings") {
    const filters = { from: isDate(sp.from) ? sp.from : null, to: isDate(sp.to) ? sp.to : null, gradeId: sp.grade || null, subjectId: sp.subject || null, presenterId: sp.teacher || null };
    body = <RecordingsReport report={await teacherReport(viewer, filters)} options={options!} filters={filters} teachers={teacherList} />;
  } else if (tab === "map") {
    body = <MapRecordings rows={await recordingRows(viewer, { onlyRecorded: true })} teachers={teacherList} options={options!} canMap={canAssignPresenters(viewer)} />;
  } else {
    const teaching = view ? Object.fromEntries(await teachingAll()) : {};
    const videos: Record<string, number> = {};
    if (tab === "people" && view) for (const r of await recordingRows(viewer, { onlyRecorded: true })) if (r.presenterId) videos[r.presenterId] = (videos[r.presenterId] ?? 0) + 1;
    body = (
      <PresentersClient
        tab={tab === "fees" ? "fees" : "people"}
        month={month}
        manage={tab === "fees" ? fees : manage}
        view={view}
        finance={finance}
        presenters={presenters}
        config={await presenterConfig()}
        statements={tab === "fees" ? await statements(viewer, month) : []}
        teaching={teaching}
        options={options ?? undefined}
        videos={tab === "people" ? videos : undefined}
      />
    );
  }
  return (
    <div className="space-y-4">
      <PageHeader title="Teachers" description={manage ? "The teachers and guests on camera: the grades and courses they teach, their recordings, their signed releases (consent to be filmed and for the videos to be used) and their fees. Managed by HR." : "The teachers and guests on camera, their grades and courses, their recordings and releases. HR manages them."} />
      {tabs.length > 1 && (
        <nav className="flex flex-wrap gap-1 border-b" aria-label="Teachers">
          {tabs.map((t) => (
            <Link key={t.key} href={`/teachers?tab=${t.key}`} className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === t.key ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")} data-teachers-tab={t.key}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}
      {body}
    </div>
  );
}
