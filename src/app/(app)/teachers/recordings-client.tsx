"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCheckIcon, DownloadIcon, Loader2Icon, PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { MetricCard } from "@/components/app/primitives";
import { BarsChart, ChartFrame } from "@/components/app/charts";
import { openExport, tableOf } from "@/components/app/export/rich-export";
import { CAT } from "@/lib/chart-colors";
import { cn } from "@/lib/utils";
import { confirmNameMatchesAction, mapRecordingsAction, setTeachingAction } from "@/app/actions/presenters";
import type { RecordingRow, TeacherFilters, TeachingPair } from "@/server/teacher-recordings";

export type Options = { grades: { id: string; name: string }[]; subjects: { id: string; name: string }[]; pairs: { gradeId: string; subjectId: string }[] };
type Report = Awaited<ReturnType<typeof import("@/server/teacher-recordings").teacherReport>>;

const hours = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);

// ---------------------------------------------------------------------------- grades and courses of one teacher
export function TeachingEditor({ presenterId, pairs, options, canEdit }: { presenterId: string; pairs: TeachingPair[]; options: Options; canEdit: boolean }) {
  const router = useRouter();
  const [list, setList] = React.useState(pairs.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })));
  const [g, setG] = React.useState("");
  const [s, setS] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const name = (x: { gradeId: string; subjectId: string }) => `${options.grades.find((o) => o.id === x.gradeId)?.name ?? "?"} · ${options.subjects.find((o) => o.id === x.subjectId)?.name ?? "?"}`;
  // Courses of the grade chosen (the curriculum's grade + subject pairs), else every subject.
  const forGrade = options.pairs.filter((p) => p.gradeId === g).map((p) => p.subjectId);
  const subjects = forGrade.length ? options.subjects.filter((x) => forGrade.includes(x.id)) : options.subjects;
  const changed = JSON.stringify(list) !== JSON.stringify(pairs.map((p) => ({ gradeId: p.gradeId, subjectId: p.subjectId })));
  const save = async () => {
    setBusy(true);
    const r = await setTeachingAction(presenterId, list);
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    toast.success("Grades and courses saved");
    router.refresh();
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs" data-teaching={presenterId}>
      <span className="text-muted-foreground">Teaches:</span>
      {!list.length && <span className="text-muted-foreground italic">no grade or course set</span>}
      {list.map((x) => (
        <span key={`${x.gradeId}|${x.subjectId}`} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary">
          {name(x)}
          {canEdit && (
            <button type="button" aria-label={`Remove ${name(x)}`} onClick={() => setList(list.filter((y) => y !== x))}>
              <XIcon className="size-3" />
            </button>
          )}
        </span>
      ))}
      {canEdit && (
        <>
          <select aria-label="Grade" className="h-7 rounded border bg-background px-1" value={g} onChange={(e) => (setG(e.target.value), setS(""))}>
            <option value="">Grade…</option>
            {options.grades.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <select aria-label="Course" className="h-7 rounded border bg-background px-1" value={s} disabled={!g} onChange={(e) => setS(e.target.value)}>
            <option value="">Course…</option>
            {subjects.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <Button size="xs" variant="outline" disabled={!g || !s || list.some((x) => x.gradeId === g && x.subjectId === s)} onClick={() => (setList([...list, { gradeId: g, subjectId: s }]), setS(""))}>
            <PlusIcon /> Add
          </Button>
          {changed && (
            <Button size="xs" disabled={busy} onClick={save} data-save-teaching>
              {busy && <Loader2Icon className="animate-spin" />} Save
            </Button>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- the report
export function RecordingsReport({ report, options, filters, teachers }: { report: Report; options: Options; filters: TeacherFilters; teachers: { id: string; name: string }[] }) {
  const [open, setOpen] = React.useState<string | null>(null);
  const t = report.totals;
  const flagged = report.teachers.filter((x) => x.flags.length);
  const exportTeachers = () =>
    openExport({
      title: "Teachers and their recordings",
      sources: {
        filtered: {
          count: report.teachers.length,
          load: async () =>
            tableOf(
              ["Teacher", "Videos", "Published", "In the pipeline", "Video minutes", "Studio minutes", "First recorded", "Last recorded", "Last 30 days", "Grades and courses", "Under-recorded"],
              report.teachers.map((x) => [x.name, String(x.videos), String(x.published), String(x.inPipeline), String(x.videoMin), String(x.studioMin), x.firstRecorded ?? "", x.lastRecorded ?? "", String(x.last30), x.assignments.map((a) => `${a.grade} ${a.subject}`).join("; "), x.flags.join("; ")]),
            ),
        },
      },
    });
  const exportCourses = () =>
    openExport({
      title: "Recordings by grade and course",
      sources: { filtered: { count: report.courses.length, load: async () => tableOf(["Grade", "Course", "Videos", "Published", "Video minutes", "Planned lessons", "Teachers"], report.courses.map((c) => [c.grade, c.subject, String(c.videos), String(c.published), String(Math.round(c.videoMin)), String(c.planned), c.teachers.join(", ")])) } },
    });
  return (
    <div className="space-y-4" data-teacher-report>
      <form action="/teachers" className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3 text-xs">
        <input type="hidden" name="tab" value="recordings" />
        <label className="flex flex-col gap-1">
          Recorded from
          <Input type="date" name="from" defaultValue={filters.from ?? ""} className="h-8 w-36" />
        </label>
        <label className="flex flex-col gap-1">
          To
          <Input type="date" name="to" defaultValue={filters.to ?? ""} className="h-8 w-36" />
        </label>
        <label className="flex flex-col gap-1">
          Grade
          <select name="grade" defaultValue={filters.gradeId ?? ""} className="h-8 rounded-md border bg-background px-2">
            <option value="">Every grade</option>
            {options.grades.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Course
          <select name="subject" defaultValue={filters.subjectId ?? ""} className="h-8 rounded-md border bg-background px-2">
            <option value="">Every course</option>
            {options.subjects.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Teacher
          <select name="teacher" defaultValue={filters.presenterId ?? ""} className="h-8 rounded-md border bg-background px-2">
            <option value="">Every teacher</option>
            {teachers.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <Button size="sm" type="submit">
          Show
        </Button>
        <a href="/teachers?tab=recordings" className="self-center text-primary hover:underline">
          Clear
        </a>
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="outline" type="button" onClick={exportTeachers}>
            <DownloadIcon /> By teacher
          </Button>
          <Button size="sm" variant="outline" type="button" onClick={exportCourses}>
            <DownloadIcon /> By course
          </Button>
        </div>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricCard label="Videos recorded" value={t.videos.toLocaleString()} hint={`${t.published} published`} />
        <MetricCard label="Video time" value={hours(t.videoMin)} hint="The finished videos' length" />
        <MetricCard label="Teachers recorded" value={t.teachersRecorded} hint={`${flagged.length} under-recorded`} tone={flagged.length ? "warning" : "default"} />
        <MetricCard label="Without a teacher" value={t.noTeacher} hint={`${t.byName} found by name, ${t.mapped} mapped by hand`} tone={t.noTeacher ? "warning" : "default"} href={t.noTeacher ? "/teachers?tab=map" : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartFrame title="Videos per teacher" description="Recorded in the period" table={{ columns: ["Teacher", "Videos", "Published", "Video minutes"], rows: report.teachers.map((x) => [x.name, x.videos, x.published, x.videoMin]) }}>
          <BarsChart horizontal labelWidth={130} height={Math.max(140, report.teachers.filter((x) => x.videos).length * 28 + 40)} data={report.teachers.filter((x) => x.videos).map((x) => ({ name: x.name, published: x.published, other: x.videos - x.published }))} xKey="name" stacked series={[{ key: "published", label: "Published", color: CAT[0] }, { key: "other", label: "Still in the pipeline", color: CAT[1] }]} />
        </ChartFrame>
        <ChartFrame title="Videos recorded per month" table={{ columns: ["Month", "Videos", "Video minutes"], rows: report.months.map((m) => [m.month, m.videos, Math.round(m.videoMin)]) }}>
          <BarsChart data={report.months.map((m) => ({ month: m.month, videos: m.videos }))} xKey="month" series={[{ key: "videos", label: "Videos", color: CAT[0] }]} />
        </ChartFrame>
      </div>

      {flagged.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Under-recorded</CardTitle>
            <CardDescription>Courses they teach still have lessons without a video and they recorded nothing in the last 30 days; or under half the teachers&apos; median ({report.median}) in the period; or no grades and courses set.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm" data-under-recorded>
              {flagged.map((x) => (
                <li key={x.id}>
                  <span className="font-medium">{x.name}</span>: <span className="text-muted-foreground">{x.flags.join("; ")}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">By teacher</CardTitle>
          <CardDescription>Open a teacher for their courses, coverage and months. Status is where each video is now: Recording, Editing, Uploading, Publication or Published.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-auto">
          <table className="w-full min-w-max text-xs" data-teacher-table>
            <thead className="text-muted-foreground">
              <tr>
                {["Teacher", "Videos", "Published", "In the pipeline", "Video time", "Studio time", "First recorded", "Last recorded", "Last 30 days"].map((h) => (
                  <th key={h} className="px-2 py-1 text-left font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.teachers.map((x) => (
                <React.Fragment key={x.id}>
                  <tr className={cn("cursor-pointer border-t hover:bg-muted/40", x.flags.length && "bg-[#E8710A]/5")} onClick={() => setOpen(open === x.id ? null : x.id)} data-teacher-row={x.name}>
                    <td className="px-2 py-1.5 font-medium">{x.name}</td>
                    <td className="px-2 py-1.5 tabular-nums">{x.videos}</td>
                    <td className="px-2 py-1.5 tabular-nums">{x.published}</td>
                    <td className="px-2 py-1.5 tabular-nums">{x.inPipeline}</td>
                    <td className="px-2 py-1.5">{hours(x.videoMin)}</td>
                    <td className="px-2 py-1.5">{hours(x.studioMin)}</td>
                    <td className="px-2 py-1.5">{x.firstRecorded ?? "–"}</td>
                    <td className="px-2 py-1.5">{x.lastRecorded ?? "–"}</td>
                    <td className="px-2 py-1.5 tabular-nums">{x.last30}</td>
                  </tr>
                  {open === x.id && (
                    <tr className="bg-muted/20">
                      <td colSpan={9} className="space-y-3 px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(x.byStatus).map(([k, v]) => (
                            <span key={k} className="rounded-full border px-2 py-0.5">
                              {k}: {v}
                            </span>
                          ))}
                        </div>
                        <div className="grid gap-3 md:grid-cols-2">
                          <div>
                            <p className="mb-1 font-medium">Courses they teach</p>
                            {!x.assignments.length && <p className="text-muted-foreground">None set (Teachers tab).</p>}
                            {x.assignments.map((a) => (
                              <div key={`${a.gradeId}|${a.subjectId}`} className="mb-1">
                                <div className="flex justify-between">
                                  <span>
                                    {a.grade} · {a.subject}
                                  </span>
                                  <span className="text-muted-foreground">
                                    {a.recordedByTeacher} by them · {a.recordedByAnyone}/{a.planned || "?"} lessons recorded
                                  </span>
                                </div>
                                {a.coverage !== null && (
                                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                    <div className="h-full rounded-full" style={{ width: `${a.coverage}%`, background: CAT[0] }} />
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                          <div>
                            <p className="mb-1 font-medium">Recorded in the period, by course</p>
                            {x.byCourse.map((c) => (
                              <p key={`${c.gradeId}|${c.subjectId}`}>
                                {c.grade} · {c.subject}: {c.videos} videos ({c.published} published, {hours(Math.round(c.videoMin))})
                              </p>
                            ))}
                            <p className="mt-2 mb-1 font-medium">By month</p>
                            <p>
                              {Object.entries(x.byMonth)
                                .sort()
                                .map(([m, n]) => `${m}: ${n}`)
                                .join(" · ") || "–"}
                            </p>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">By grade and course</CardTitle>
        </CardHeader>
        <CardContent className="overflow-auto">
          <table className="w-full text-xs" data-course-table>
            <thead className="text-muted-foreground">
              <tr>
                {["Grade", "Course", "Videos", "Published", "Video time", "Planned lessons", "Teachers"].map((h) => (
                  <th key={h} className="px-2 py-1 text-left font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.courses.map((c, i) => (
                <tr key={i} className="border-t">
                  <td className="px-2 py-1.5">{c.grade}</td>
                  <td className="px-2 py-1.5">{c.subject}</td>
                  <td className="px-2 py-1.5 tabular-nums">{c.videos}</td>
                  <td className="px-2 py-1.5 tabular-nums">{c.published}</td>
                  <td className="px-2 py-1.5">{hours(Math.round(c.videoMin))}</td>
                  <td className="px-2 py-1.5 tabular-nums">{c.planned || "–"}</td>
                  <td className="px-2 py-1.5">{c.teachers.join(", ") || <span className="text-[#E8710A]">No teacher found</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------- mapping past recordings
const SOURCE_LABEL: Record<RecordingRow["source"], string> = { mapped: "Mapped by hand", name: "Found by name", none: "No teacher", excluded: "Not one of ours" };
const SOURCE_CLS: Record<RecordingRow["source"], string> = { mapped: "bg-[#188038]/10 text-[#188038]", name: "bg-[#1a73e8]/10 text-[#1a73e8]", none: "bg-[#E8710A]/10 text-[#E8710A]", excluded: "bg-muted text-muted-foreground" };

export function MapRecordings({ rows, teachers, options, canMap }: { rows: RecordingRow[]; teachers: { id: string; name: string }[]; options: Options; canMap: boolean }) {
  const router = useRouter();
  const [show, setShow] = React.useState<RecordingRow["source"] | "all">(rows.some((r) => r.source === "none") ? "none" : "all");
  const [grade, setGrade] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [q, setQ] = React.useState("");
  const [ticked, setTicked] = React.useState<string[]>([]);
  const [to, setTo] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const list = rows.filter((r) => (show === "all" || r.source === show) && (!grade || r.gradeId === grade) && (!subject || r.subjectId === subject) && (!q || `${r.code} ${r.title} ${r.nameOnPart ?? ""} ${r.sessionNames.join(" ")} ${r.presenterName ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const map = async (ids: string[], p: string | null | "auto") => {
    setBusy(true);
    const r = await mapRecordingsAction(ids, p);
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    toast.success(`${r.data} recordings mapped`);
    setTicked([]);
    router.refresh();
  };
  const counts = (s: RecordingRow["source"]) => rows.filter((r) => r.source === s).length;
  return (
    <div className="space-y-3" data-map-recordings>
      <p className="rounded-lg border bg-muted/40 p-2 text-sm">
        Which teacher each recorded video belongs to. Without a mapping, the name on the part (Teacher) or on its recorded sessions is matched against each teacher&apos;s name and other names. Mapping here changes nothing on the parts, their sessions or their publication: it only says whose video it is, for the report.
      </p>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(["none", "name", "mapped", "excluded", "all"] as const).map((s) => (
          <Button key={s} size="xs" variant={show === s ? "default" : "outline"} onClick={() => setShow(s)} data-map-show={s}>
            {s === "all" ? `All (${rows.length})` : `${SOURCE_LABEL[s]} (${counts(s)})`}
          </Button>
        ))}
        <select aria-label="Grade" className="h-7 rounded border bg-background px-1" value={grade} onChange={(e) => setGrade(e.target.value)}>
          <option value="">Every grade</option>
          {options.grades.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <select aria-label="Course" className="h-7 rounded border bg-background px-1" value={subject} onChange={(e) => setSubject(e.target.value)}>
          <option value="">Every course</option>
          {options.subjects.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <Input placeholder="Search code, title, name" value={q} onChange={(e) => setQ(e.target.value)} className="h-7 w-48 text-xs" />
        {canMap && counts("name") > 0 && (
          <Button size="xs" variant="outline" className="ml-auto" disabled={busy} onClick={async () => {
            setBusy(true);
            const r = await confirmNameMatchesAction();
            setBusy(false);
            if (!r.ok) return void toast.error(r.error);
            toast.success(`${r.data} name matches kept as mappings`);
            router.refresh();
          }}>
            <CheckCheckIcon /> Keep every name match as a mapping
          </Button>
        )}
      </div>
      {canMap && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2 text-xs">
          <span>{ticked.length} ticked:</span>
          <select aria-label="Map to teacher" className="h-8 rounded border bg-background px-2" value={to} onChange={(e) => setTo(e.target.value)} data-map-to>
            <option value="">Choose a teacher…</option>
            {teachers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <Button size="xs" disabled={busy || !ticked.length || !to} onClick={() => map(ticked, to)} data-map-apply>
            Map to this teacher
          </Button>
          <Button size="xs" variant="outline" disabled={busy || !ticked.length} onClick={() => map(ticked, null)}>
            Not one of our teachers
          </Button>
          <Button size="xs" variant="ghost" disabled={busy || !ticked.length} onClick={() => map(ticked, "auto")}>
            Back to matching by name
          </Button>
          <Button size="xs" variant="ghost" className="ml-auto" onClick={() => setTicked(ticked.length === list.length ? [] : list.map((r) => r.itemId))}>
            {ticked.length === list.length && list.length ? "Untick all" : `Tick all ${list.length}`}
          </Button>
        </div>
      )}
      <div className="max-h-[65vh] overflow-auto rounded-lg border">
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              {canMap && <th className="w-8 px-2 py-1" />}
              {["Part", "Grade · course", "Status", "Recorded", "Name on the part / sessions", "Teacher", ""].map((h, i) => (
                <th key={i} className="px-2 py-1 text-left font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.slice(0, 1500).map((r) => (
              <tr key={r.itemId} className="border-t align-top" data-map-row={r.code}>
                {canMap && (
                  <td className="px-2 py-1.5">
                    <Checkbox checked={ticked.includes(r.itemId)} onCheckedChange={(v) => setTicked(v ? [...ticked, r.itemId] : ticked.filter((x) => x !== r.itemId))} aria-label={`Tick ${r.code}`} />
                  </td>
                )}
                <td className="px-2 py-1.5">
                  <a href={`/items/${r.itemId}`} className="font-medium text-primary hover:underline">
                    {r.code}
                  </a>
                  <p className="text-muted-foreground">{r.title}</p>
                </td>
                <td className="px-2 py-1.5">
                  {r.grade ?? "–"} · {r.subject ?? "–"}
                </td>
                <td className="px-2 py-1.5">{r.status}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{r.recordedOn ?? (r.recorded ? "yes" : "not yet")}</td>
                <td className="px-2 py-1.5">{[r.nameOnPart, ...r.sessionNames.filter((n) => n !== r.nameOnPart)].filter(Boolean).join(" / ") || <span className="text-muted-foreground">none</span>}</td>
                <td className="px-2 py-1.5">
                  <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-medium", SOURCE_CLS[r.source])}>{SOURCE_LABEL[r.source]}</span> {r.presenterName}
                </td>
                <td className="px-2 py-1.5">
                  {canMap && r.suggestions.map((s) => (
                    <Button key={s.id} size="xs" variant="outline" className="mb-1 mr-1" title={s.why} disabled={busy} onClick={() => map([r.itemId], s.id)}>
                      {s.name}
                    </Button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p className="p-3 text-sm text-muted-foreground">Nothing here.</p>}
        {list.length > 1500 && <p className="p-2 text-xs text-muted-foreground">Showing the first 1,500; narrow with the filters.</p>}
      </div>
    </div>
  );
}
