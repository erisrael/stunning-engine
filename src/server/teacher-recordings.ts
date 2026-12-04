// Teachers (the presenters table) and their recordings.
// - Each teacher teaches one or more grade + course pairs (presenter_teaching).
// - Which teacher a part (video) belongs to is READ from production, never written to it: a mapping made by hand
//   (item_presenters) wins; otherwise the name on the part (Teacher) or on its recorded sessions (Presenter) is
//   matched against the teacher's name and other names. The parts, their sessions and publication are not changed.
// - The report: videos per teacher, grade, course and month, recorded minutes, where each video is in the
//   pipeline (Recording, Editing, Uploading, Publication, published), coverage of the courses they teach, and who
//   is under-recorded.

import { all, get, nowIso, parseJson, run, tx } from "./db";
import { scopeSql, type AppUser } from "./users";
import { audit, WorkflowError } from "./workflow";
import { canAssignPresenters, canPresenters, seesPresenters } from "./presenters";
import { STAGE_LABELS, type Stage } from "@/lib/domain";

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const DONE_SESSION = ["done", "completed", "recorded"];

function needView(u: AppUser) {
  if (!seesPresenters(u)) throw new WorkflowError("FORBIDDEN", "HR and the production team leads see teachers.");
}

// ---------------------------------------------------------------------------
// Grades and courses each teacher teaches
// ---------------------------------------------------------------------------

export type TeachingPair = { gradeId: string; subjectId: string; grade: string; subject: string };

export async function gradeSubjectOptions() {
  const grades = await all<{ id: string; name: string; sort: number }>("SELECT id, name, sort FROM grades WHERE active = 1 ORDER BY sort, name");
  const subjects = await all<{ id: string; name: string; sort: number }>("SELECT id, name, sort FROM subjects WHERE active = 1 ORDER BY sort, name");
  const pairs = await all<{ grade_id: string; subject_id: string }>("SELECT grade_id, subject_id FROM grade_subjects");
  return { grades, subjects, pairs: pairs.map((p) => ({ gradeId: p.grade_id, subjectId: p.subject_id })) };
}

export async function teachingAll(): Promise<Map<string, TeachingPair[]>> {
  const rows = await all<{ presenter_id: string; grade_id: string; subject_id: string; grade: string; subject: string }>(
    `SELECT t.presenter_id, t.grade_id, t.subject_id, g.name AS grade, s.name AS subject FROM presenter_teaching t JOIN grades g ON g.id = t.grade_id JOIN subjects s ON s.id = t.subject_id ORDER BY g.sort, g.name, s.sort, s.name`,
  );
  const out = new Map<string, TeachingPair[]>();
  for (const r of rows) out.set(r.presenter_id, [...(out.get(r.presenter_id) ?? []), { gradeId: r.grade_id, subjectId: r.subject_id, grade: r.grade, subject: r.subject }]);
  return out;
}

// Replaces a teacher's grade + course pairs.
export async function setTeaching(user: AppUser, presenterId: string, pairs: { gradeId: string; subjectId: string }[]) {
  if (!canPresenters(user)) throw new WorkflowError("FORBIDDEN", "Only people who register teachers set the grades and courses they teach.");
  const p = await get<{ name: string }>("SELECT name FROM presenters WHERE id = ?", presenterId);
  if (!p) throw new WorkflowError("NOT_FOUND", "Teacher not found.");
  const opts = await gradeSubjectOptions();
  const gs = new Set(opts.grades.map((g) => g.id));
  const ss = new Set(opts.subjects.map((s) => s.id));
  const clean = [...new Map((pairs ?? []).filter((x) => gs.has(x.gradeId) && ss.has(x.subjectId)).map((x) => [`${x.gradeId}|${x.subjectId}`, x])).values()].slice(0, 200);
  const now = nowIso();
  await tx(async () => {
    await run("DELETE FROM presenter_teaching WHERE presenter_id = ?", presenterId);
    for (const x of clean) await run("INSERT INTO presenter_teaching (presenter_id, grade_id, subject_id, created_by, created_at) VALUES (?, ?, ?, ?, ?)", presenterId, x.gradeId, x.subjectId, user.id, now);
  });
  await audit({ actor: user }, { action: "presenter.teaching", summary: `${user.name} set ${p.name}'s grades and courses (${clean.length})` });
  return clean.length;
}

// ---------------------------------------------------------------------------
// Videos and their teacher (read from production)
// ---------------------------------------------------------------------------

export type RecordingRow = {
  itemId: string;
  code: string;
  title: string;
  gradeId: string | null;
  grade: string | null;
  subjectId: string | null;
  subject: string | null;
  unit: string | null;
  stage: string | null;
  lifecycle: string;
  status: string; // Recording, Editing, Uploading, Publication, Published, Draft, Archived
  recorded: boolean;
  recordedOn: string | null;
  videoMin: number | null; // the finished video's length (Actual duration)
  studioMin: number; // recorded sessions' time
  nameOnPart: string | null;
  sessionNames: string[];
  presenterId: string | null;
  presenterName: string | null;
  source: "mapped" | "name" | "none" | "excluded";
  suggestions: { id: string; name: string; why: string }[];
};

type P = { id: string; name: string; aliases: string | null; active: number };

function statusOf(i: { stage: string | null; lifecycle: string; stage_status: string | null }) {
  if (i.lifecycle === "published") return "Published";
  if (i.lifecycle === "archived") return "Archived";
  if (i.lifecycle === "cancelled") return "Cancelled";
  if (i.stage) return STAGE_LABELS[i.stage as Stage] ?? i.stage;
  return "Draft";
}

// Every part with its teacher. Cancelled parts are left out.
export async function recordingRows(user: AppUser, opts: { onlyRecorded?: boolean } = {}): Promise<RecordingRow[]> {
  needView(user);
  const sc = scopeSql(user, "i");
  const items = await all<{
    id: string; code: string; title: string; teacher: string | null; stage: string | null; stage_status: string | null; lifecycle: string; recorded_at: string | null; edited_at: string | null; published_at: string | null; actual_duration_min: number | null;
    grade_id: string | null; grade: string | null; subject_id: string | null; subject: string | null; unit: string | null;
  }>(
    `SELECT i.id, i.code, i.title, i.teacher, i.stage, i.stage_status, i.lifecycle, i.recorded_at, i.edited_at, i.published_at, i.actual_duration_min,
       m.grade_id, g.name AS grade, m.subject_id, s.name AS subject, u.title AS unit
     FROM items i
     LEFT JOIN LATERAL (SELECT grade_id, subject_id, unit_id FROM item_memberships WHERE item_id = i.id ORDER BY is_primary DESC LIMIT 1) m ON TRUE
     LEFT JOIN grades g ON g.id = m.grade_id LEFT JOIN subjects s ON s.id = m.subject_id LEFT JOIN units u ON u.id = m.unit_id
     WHERE i.lifecycle <> 'cancelled' AND ${sc.sql}
     ORDER BY g.sort, s.sort, i.code`,
    ...sc.params,
  );
  const sessions = await all<{ item_id: string; presenter: string | null; status: string; scheduled_start: string; duration_min: number }>("SELECT item_id, presenter, status, scheduled_start, duration_min FROM recording_sessions");
  const byItem = new Map<string, typeof sessions>();
  for (const s of sessions) byItem.set(s.item_id, [...(byItem.get(s.item_id) ?? []), s]);
  const mapped = new Map((await all<{ item_id: string; presenter_id: string | null }>("SELECT item_id, presenter_id FROM item_presenters")).map((r) => [r.item_id, r.presenter_id]));
  const people = await all<P>("SELECT id, name, aliases, active FROM presenters");
  const pname = new Map(people.map((p) => [p.id, p.name]));
  const byName = new Map<string, P>();
  for (const p of people) for (const n of [p.name, ...parseJson<string[]>(p.aliases, [])]) if (norm(n) && (!byName.has(norm(n)) || p.active)) byName.set(norm(n), p);
  const teaching = await teachingAll();
  const out: RecordingRow[] = [];
  for (const i of items) {
    const ss = byItem.get(i.id) ?? [];
    const done = ss.filter((s) => DONE_SESSION.includes(s.status));
    const recordedOn = i.recorded_at?.slice(0, 10) ?? done.map((s) => s.scheduled_start.slice(0, 10)).sort().at(-1) ?? null;
    const recorded = !!recordedOn || ["editing", "uploading", "publication"].includes(i.stage ?? "") || i.lifecycle === "published";
    if (opts.onlyRecorded && !recorded) continue;
    const sessionNames = [...new Set(ss.map((s) => s.presenter).filter((x): x is string => !!x?.trim()))];
    let presenterId: string | null = null;
    let source: RecordingRow["source"] = "none";
    if (mapped.has(i.id)) {
      presenterId = mapped.get(i.id) ?? null;
      source = presenterId ? "mapped" : "excluded";
    } else {
      const hit = [i.teacher, ...sessionNames].map((n) => byName.get(norm(n))).find(Boolean);
      if (hit) (presenterId = hit.id), (source = "name");
    }
    // For parts without a teacher: who teaches this grade + course, and close names.
    const suggestions: RecordingRow["suggestions"] = [];
    if (!presenterId && source !== "excluded") {
      const names = [i.teacher, ...sessionNames].map(norm).filter(Boolean);
      for (const p of people) {
        if (!p.active) continue;
        const pn = [p.name, ...parseJson<string[]>(p.aliases, [])].map(norm);
        const close = names.some((n) => pn.some((x) => x && (x.includes(n) || n.includes(x) || x.split(" ")[0] === n.split(" ")[0])));
        const teaches = (teaching.get(p.id) ?? []).some((t) => t.gradeId === i.grade_id && t.subjectId === i.subject_id);
        if (close || teaches) suggestions.push({ id: p.id, name: p.name, why: close && teaches ? "Similar name, teaches this course" : close ? "Similar name" : "Teaches this grade and course" });
      }
      suggestions.sort((a, b) => (a.why.length > b.why.length ? -1 : 1));
    }
    out.push({
      itemId: i.id,
      code: i.code,
      title: i.title,
      gradeId: i.grade_id,
      grade: i.grade,
      subjectId: i.subject_id,
      subject: i.subject,
      unit: i.unit,
      stage: i.stage,
      lifecycle: i.lifecycle,
      status: statusOf(i),
      recorded,
      recordedOn,
      videoMin: i.actual_duration_min === null ? null : Number(i.actual_duration_min),
      studioMin: done.reduce((s, x) => s + Number(x.duration_min || 0), 0),
      nameOnPart: i.teacher,
      sessionNames,
      presenterId,
      presenterName: presenterId ? pname.get(presenterId) ?? null : null,
      source,
      suggestions: suggestions.slice(0, 4),
    });
  }
  return out;
}

// Maps parts to a teacher by hand: a teacher, "none of ours" (null), or back to matching by name ("auto").
// Only item_presenters changes.
export async function mapRecordings(user: AppUser, itemIds: string[], presenterId: string | null | "auto") {
  if (!canAssignPresenters(user)) throw new WorkflowError("FORBIDDEN", "Mapping recordings to teachers needs the Teachers, Assign permission.");
  const ids = [...new Set((itemIds ?? []).filter(Boolean))].slice(0, 5000);
  if (!ids.length) throw new WorkflowError("VALIDATION", "Choose the recordings.");
  let name = "matching by name";
  if (presenterId && presenterId !== "auto") {
    const p = await get<{ name: string }>("SELECT name FROM presenters WHERE id = ?", presenterId);
    if (!p) throw new WorkflowError("NOT_FOUND", "Teacher not found.");
    name = p.name;
  } else if (presenterId === null) name = "no teacher";
  const found = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    for (const r of await all<{ id: string }>(`SELECT id FROM items WHERE id IN (${part.map(() => "?").join(",")})`, ...part)) found.add(r.id);
  }
  const now = nowIso();
  await tx(async () => {
    for (const id of found) {
      if (presenterId === "auto") await run("DELETE FROM item_presenters WHERE item_id = ?", id);
      else
        await run(
          "INSERT INTO item_presenters (item_id, presenter_id, mapped_by, mapped_at) VALUES (?, ?, ?, ?) ON CONFLICT (item_id) DO UPDATE SET presenter_id = excluded.presenter_id, mapped_by = excluded.mapped_by, mapped_at = excluded.mapped_at",
          id,
          presenterId,
          user.id,
          now,
        );
    }
  });
  await audit({ actor: user }, { action: "presenter.mapped", summary: `${user.name} mapped ${found.size} recordings to ${name}` });
  return found.size;
}

// Accepts the name matches as they are (makes them mappings), e.g. before teachers' other names change.
export async function confirmNameMatches(user: AppUser) {
  if (!canAssignPresenters(user)) throw new WorkflowError("FORBIDDEN", "Mapping recordings to teachers needs the Teachers, Assign permission.");
  const rows = (await recordingRows(user)).filter((r) => r.source === "name" && r.presenterId);
  const byP = new Map<string, string[]>();
  for (const r of rows) byP.set(r.presenterId!, [...(byP.get(r.presenterId!) ?? []), r.itemId]);
  let n = 0;
  for (const [p, ids] of byP) n += await mapRecordings(user, ids, p);
  return n;
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

export type TeacherFilters = { from?: string | null; to?: string | null; gradeId?: string | null; subjectId?: string | null; presenterId?: string | null };
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function teacherReport(user: AppUser, f: TeacherFilters = {}) {
  needView(user);
  const all_ = await recordingRows(user);
  const inCourse = (r: RecordingRow) => (!f.gradeId || r.gradeId === f.gradeId) && (!f.subjectId || r.subjectId === f.subjectId);
  const inDates = (r: RecordingRow) => (!isDate(f.from) || (r.recordedOn ?? "") >= f.from) && (!isDate(f.to) || (r.recordedOn ?? "9999") <= f.to);
  const rows = all_.filter((r) => r.recorded && inCourse(r) && inDates(r) && (!f.presenterId || r.presenterId === f.presenterId));
  const people = await all<{ id: string; name: string; kind: string; active: number }>("SELECT id, name, kind, active FROM presenters ORDER BY name");
  const teaching = await teachingAll();
  // Planned lessons per grade + course (the curriculum), and how many of that course's parts are recorded at all.
  const planned = new Map((await all<{ grade_id: string; subject_id: string; n: number }>("SELECT u.grade_id, u.subject_id, COUNT(l.id) AS n FROM lessons l JOIN units u ON u.id = l.unit_id GROUP BY u.grade_id, u.subject_id")).map((r) => [`${r.grade_id}|${r.subject_id}`, Number(r.n)]));
  const recordedAll = all_.filter((r) => r.recorded);
  const courseRecorded = new Map<string, number>();
  for (const r of recordedAll) courseRecorded.set(`${r.gradeId}|${r.subjectId}`, (courseRecorded.get(`${r.gradeId}|${r.subjectId}`) ?? 0) + 1);
  const monthOf = (d: string | null) => (d ? d.slice(0, 7) : "Unknown");
  const today = new Date().toISOString().slice(0, 10);
  const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);

  const teachers = people
    .map((p) => {
      const mine = rows.filter((r) => r.presenterId === p.id);
      const mineAll = recordedAll.filter((r) => r.presenterId === p.id);
      const pairs = teaching.get(p.id) ?? [];
      const byCourse = new Map<string, { grade: string; subject: string; gradeId: string | null; subjectId: string | null; videos: number; videoMin: number; studioMin: number; published: number }>();
      for (const r of mine) {
        const k = `${r.gradeId}|${r.subjectId}`;
        const e = byCourse.get(k) ?? { grade: r.grade ?? "No grade", subject: r.subject ?? "No course", gradeId: r.gradeId, subjectId: r.subjectId, videos: 0, videoMin: 0, studioMin: 0, published: 0 };
        e.videos++;
        e.videoMin += r.videoMin ?? 0;
        e.studioMin += r.studioMin;
        if (r.status === "Published") e.published++;
        byCourse.set(k, e);
      }
      const byStatus: Record<string, number> = {};
      for (const r of mine) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
      const byMonth: Record<string, number> = {};
      for (const r of mine) byMonth[monthOf(r.recordedOn)] = (byMonth[monthOf(r.recordedOn)] ?? 0) + 1;
      const dates = mineAll.map((r) => r.recordedOn).filter((x): x is string => !!x).sort();
      const assignments = pairs.map((t) => {
        const k = `${t.gradeId}|${t.subjectId}`;
        const plannedN = planned.get(k) ?? 0;
        const byMe = mineAll.filter((r) => r.gradeId === t.gradeId && r.subjectId === t.subjectId).length;
        const byAnyone = courseRecorded.get(k) ?? 0;
        return { ...t, planned: plannedN, recordedByTeacher: byMe, recordedByAnyone: byAnyone, remaining: Math.max(0, plannedN - byAnyone), coverage: plannedN ? Math.round((Math.min(byAnyone, plannedN) / plannedN) * 100) : null };
      });
      return {
        id: p.id,
        name: p.name,
        kind: p.kind,
        active: !!Number(p.active),
        videos: mine.length,
        published: mine.filter((r) => r.status === "Published").length,
        inPipeline: mine.filter((r) => !["Published", "Archived"].includes(r.status)).length,
        videoMin: Math.round(mine.reduce((s, r) => s + (r.videoMin ?? 0), 0)),
        studioMin: Math.round(mine.reduce((s, r) => s + r.studioMin, 0)),
        firstRecorded: dates[0] ?? null,
        lastRecorded: dates.at(-1) ?? null,
        last30: mineAll.filter((r) => (r.recordedOn ?? "") >= d30 && (r.recordedOn ?? "") <= today).length,
        byStatus,
        byMonth,
        byCourse: [...byCourse.values()].sort((a, b) => b.videos - a.videos),
        assignments,
        flags: [] as string[],
      };
    })
    .filter((t) => t.active || t.videos);

  // Under-recorded: courses they teach still have lessons without a video, and they recorded nothing in the last
  // 30 days; or they recorded less than half the median of the teachers in the period.
  const counts = teachers.filter((t) => t.assignments.length || t.videos).map((t) => t.videos).sort((a, b) => a - b);
  const median = counts.length ? counts[Math.floor(counts.length / 2)] : 0;
  for (const t of teachers) {
    const open = t.assignments.filter((a) => a.remaining > 0);
    if (open.length && t.last30 === 0) t.flags.push(`No recordings in the last 30 days; ${open.reduce((s, a) => s + a.remaining, 0)} lessons of their courses have no video yet`);
    if ((t.assignments.length || t.videos) && median >= 4 && t.videos < median / 2) t.flags.push(`${t.videos} videos in this period, under half the median (${median})`);
    if (!t.assignments.length && t.active) t.flags.push("No grades or courses set");
  }

  // By grade + course, and by month (all teachers).
  const courses = new Map<string, { grade: string; subject: string; videos: number; videoMin: number; teachers: Set<string>; planned: number; published: number }>();
  for (const r of rows) {
    const k = `${r.gradeId}|${r.subjectId}`;
    const e = courses.get(k) ?? { grade: r.grade ?? "No grade", subject: r.subject ?? "No course", videos: 0, videoMin: 0, teachers: new Set<string>(), planned: planned.get(k) ?? 0, published: 0 };
    e.videos++;
    e.videoMin += r.videoMin ?? 0;
    if (r.presenterName) e.teachers.add(r.presenterName);
    if (r.status === "Published") e.published++;
    courses.set(k, e);
  }
  const months = new Map<string, { month: string; videos: number; videoMin: number }>();
  for (const r of rows) {
    const m = months.get(monthOf(r.recordedOn)) ?? { month: monthOf(r.recordedOn), videos: 0, videoMin: 0 };
    m.videos++;
    m.videoMin += r.videoMin ?? 0;
    months.set(m.month, m);
  }
  return {
    filters: f,
    totals: {
      videos: rows.length,
      mapped: rows.filter((r) => r.source === "mapped").length,
      byName: rows.filter((r) => r.source === "name").length,
      noTeacher: rows.filter((r) => r.source === "none").length,
      excluded: rows.filter((r) => r.source === "excluded").length,
      published: rows.filter((r) => r.status === "Published").length,
      videoMin: Math.round(rows.reduce((s, r) => s + (r.videoMin ?? 0), 0)),
      teachersRecorded: new Set(rows.map((r) => r.presenterId).filter(Boolean)).size,
    },
    teachers: teachers.sort((a, b) => b.videos - a.videos || a.name.localeCompare(b.name)),
    courses: [...courses.values()].map((c) => ({ ...c, teachers: [...c.teachers].sort() })).sort((a, b) => a.grade.localeCompare(b.grade, undefined, { numeric: true }) || a.subject.localeCompare(b.subject)),
    months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
    median,
  };
}
