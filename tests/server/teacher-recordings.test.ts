// Teachers and their recordings: the grades and courses a teacher teaches, finding each video's teacher by name,
// mapping past recordings by hand (production data stays exactly as it was), and the report.
import { all, get, run, closeDb, nowIso, uid } from "../../src/server/db";
import { loadUser } from "../../src/server/users";
import { upsertAccount } from "../../src/server/workspace-data";
import { createItem } from "../../src/server/workflow";
import * as pr from "../../src/server/presenters";
import * as tr from "../../src/server/teacher-recordings";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra?: unknown) => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && extra !== undefined ? ` ${JSON.stringify(extra).slice(0, 500)}` : ""}`);
};
const throws = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

async function main() {
  const admin = (await loadUser((await get<{ id: string }>("SELECT id FROM users WHERE email = 'admin@demo.local'"))!.id))!;
  const mk = async (key: string, roles: string[]) => (await loadUser((await upsertAccount({ name: key, email: `${key}@teach.local`, title: "Staff", roles: roles as never, password: "Teachers-2026!", mustChangePassword: false })).id))!;
  const hr = await mk("tchr-hr", ["hr_manager"]);
  const am = await mk("tchr-am", ["assistant_manager"]);
  const dev = await mk("tchr-dev", ["developer"]);
  const mgr = await mk("tchr-mgr", ["manager"]);

  const grades = await all<{ id: string }>("SELECT id FROM grades ORDER BY sort LIMIT 2");
  // The demo workspace may have one subject: a second one for this test.
  if (Number((await get<{ n: number }>("SELECT COUNT(*) AS n FROM subjects"))!.n) < 2) {
    await run("INSERT INTO subjects (id, code, name, sort) VALUES ('sub_tchr_test', 'TCHRT', 'Teachers Test Course', 99)");
    await run("INSERT INTO grade_subjects (grade_id, subject_id) VALUES (?, 'sub_tchr_test') ON CONFLICT DO NOTHING", grades[0].id);
  }
  const subjects = await all<{ id: string }>("SELECT id FROM subjects ORDER BY sort LIMIT 2");
  const g1 = grades[0].id, s1 = subjects[0].id, s2 = subjects[1].id;

  const dani = await pr.savePresenter(hr, { name: "Daniel Bekele", kind: "teacher", aliases: ["Teacher Dani", "Mr. Dani"] });
  const meron = await pr.savePresenter(hr, { name: "Meron Ayele", kind: "teacher" });

  // ---------------------------------------------------------------- grades and courses
  check("someone outside cannot set what a teacher teaches", !!(await throws(() => tr.setTeaching(dev, dani, [{ gradeId: g1, subjectId: s1 }]))));
  check("the manager (view only) cannot either", !!(await throws(() => tr.setTeaching(mgr, dani, [{ gradeId: g1, subjectId: s1 }]))));
  const n = await tr.setTeaching(hr, dani, [{ gradeId: g1, subjectId: s1 }, { gradeId: g1, subjectId: s2 }, { gradeId: g1, subjectId: s1 }, { gradeId: "nope", subjectId: s1 }]);
  check("a teacher teaches several grade + course pairs (duplicates and unknown ones dropped)", n === 2 && (await tr.teachingAll()).get(dani)?.length === 2);
  await tr.setTeaching(hr, meron, [{ gradeId: g1, subjectId: s2 }]);

  // ---------------------------------------------------------------- recordings, as production has them
  const p1 = await createItem({ actor: admin }, { gradeId: g1, subjectId: s1, title: "Dani part 1", teacher: "Teacher Dani" });
  const p2 = await createItem({ actor: admin }, { gradeId: g1, subjectId: s2, title: "Unnamed part", teacher: null as never });
  const p3 = await createItem({ actor: admin }, { gradeId: g1, subjectId: s2, title: "Session-named part", teacher: null as never });
  // Recorded earlier (as an imported tracker or the Recording stage leaves them): dates, durations, a session.
  await run("UPDATE items SET recorded_at = ?, actual_duration_min = 18, stage = 'editing', lifecycle = 'in_production' WHERE id = ?", "2026-11-10T09:00:00.000Z", p1.id);
  await run("UPDATE items SET recorded_at = ?, actual_duration_min = 22, lifecycle = 'published', published_at = ? WHERE id = ?", "2026-11-12T09:00:00.000Z", nowIso(), p2.id);
  await run("INSERT INTO recording_sessions (id, item_id, scheduled_start, duration_min, presenter, status, created_at) VALUES (?, ?, ?, 90, 'Meron Ayele', 'done', ?)", uid("rs_"), p3.id, "2026-11-20T08:00:00.000Z", nowIso());
  const snapshot = async () => JSON.stringify([await all("SELECT * FROM items WHERE id IN (?, ?, ?) ORDER BY id", p1.id, p2.id, p3.id), await all("SELECT * FROM recording_sessions WHERE item_id IN (?, ?, ?) ORDER BY id", p1.id, p2.id, p3.id)]);
  const before = await snapshot();

  const rows = await tr.recordingRows(hr);
  const r = (id: string) => rows.find((x) => x.itemId === id)!;
  check("a video is matched to its teacher by another name on the part", r(p1.id).presenterId === dani && r(p1.id).source === "name" && r(p1.id).status === "Editing");
  check("…or by the presenter on its recorded session", r(p3.id).presenterId === meron && r(p3.id).studioMin === 90 && r(p3.id).recordedOn === "2026-11-20");
  check("a video without a name has no teacher, with suggestions from who teaches the course", r(p2.id).source === "none" && r(p2.id).suggestions.some((s) => s.id === dani) && r(p2.id).suggestions.some((s) => s.id === meron));
  check("people outside cannot see teachers' recordings", !!(await throws(() => tr.recordingRows(dev))));

  // ---------------------------------------------------------------- mapping past recordings
  check("mapping needs the Assign permission", !!(await throws(() => tr.mapRecordings(mgr, [p2.id], meron))));
  check("the assistant manager (Assign) may map", (await tr.mapRecordings(am, [p2.id], meron)) === 1);
  await tr.mapRecordings(hr, [p1.id], meron); // a wrong name on the part, corrected by hand
  let after = await tr.recordingRows(hr);
  check("a mapping by hand wins over the name", after.find((x) => x.itemId === p1.id)!.presenterId === meron && after.find((x) => x.itemId === p1.id)!.source === "mapped");
  await tr.mapRecordings(hr, [p1.id], "auto");
  after = await tr.recordingRows(hr);
  check("back to matching by name", after.find((x) => x.itemId === p1.id)!.presenterId === dani && after.find((x) => x.itemId === p1.id)!.source === "name");
  await tr.mapRecordings(hr, [p3.id], null);
  check("marked as no teacher of ours", (await tr.recordingRows(hr)).find((x) => x.itemId === p3.id)!.source === "excluded");
  await tr.mapRecordings(hr, [p3.id], "auto");
  const confirmed = await tr.confirmNameMatches(hr);
  check("name matches can be confirmed as mappings in one go", confirmed >= 2 && !!(await get("SELECT 1 AS x FROM item_presenters WHERE item_id = ? AND presenter_id = ?", p1.id, dani)));
  check("PRODUCTION DATA UNCHANGED: parts and their sessions are exactly as before", (await snapshot()) === before);

  // ---------------------------------------------------------------- report
  const rep = await tr.teacherReport(hr, {});
  const t = (id: string) => rep.teachers.find((x) => x.id === id)!;
  check("videos per teacher", t(dani).videos === 1 && t(meron).videos === 2, rep.teachers.map((x) => [x.name, x.videos]));
  check("minutes, published and the pipeline", t(meron).videoMin === 22 && t(meron).published === 1 && t(meron).studioMin === 90 && t(dani).byStatus.Editing === 1);
  check("per course and per month", t(meron).byCourse[0].videos === 2 && rep.months.some((m) => m.month === "2026-11" && m.videos === 3));
  check("the courses they teach, with what is recorded", t(dani).assignments.length === 2 && t(dani).assignments.every((a) => typeof a.recordedByAnyone === "number"));
  check("filters by course", (await tr.teacherReport(hr, { subjectId: s1 })).totals.videos === 1);
  check("filters by dates", (await tr.teacherReport(hr, { from: "2026-11-15" })).totals.videos === 1);
  const none = await pr.savePresenter(hr, { name: "New Teacher" });
  check("a teacher without grades or courses is flagged", (await tr.teacherReport(hr, {})).teachers.find((x) => x.id === none)!.flags.some((f) => /No grades/.test(f)));

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    console.log("FAIL crashed");
    process.exitCode = 1;
  })
  .finally(() => closeDb());
