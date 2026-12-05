import { all, get, nowIso, run } from "./db";
import {
  DEFAULT_LEAD_PERMISSIONS,
  DEFAULT_PERMISSIONS,
  EDITORIAL_CAPABILITIES,
  NAV_CAPABILITIES,
  ROLES,
  STAGES,
  leadKey,
  type Capability,
  type PermissionMatrix,
  type Role,
  type Stage,
} from "@/lib/domain";
import { DEFAULT_TEAM_RULES, teamRules, type TeamRules } from "@/lib/team-rules";

// verify: the team lead must also verify the line before the handoff.
export type ChecklistItem = { key: string; label: string; required: boolean; verify?: boolean };

export const TRANSFER_MODES = ["link", "disk", "either"] as const;
export type TransferMode = (typeof TRANSFER_MODES)[number];

export type Settings = {
  workspace: {
    name: string;
    timezone: string;
    weekStartsOn: number;
    codePrefix: string;
    calendarDisplay: "gregorian" | "ethiopian" | "both";
    // The colour theme preset for everyone who has not chosen one ("" = plain Light or Dark); src/lib/themes.ts.
    themePreset?: string;
    // The UI style for everyone who has not chosen one, and the styles people may pick (empty: all); src/lib/ui-styles.ts.
    uiStyle?: string;
    uiStyles?: string[];
    // Motion for everyone who has not chosen (Configure whole system): off, subtle or cinematic, and whether people
    // may turn the cinematic mode on for themselves. The icon pack for everyone who has not chosen one.
    motionDefault?: "off" | "subtle" | "cinematic";
    cinematicAllowed?: boolean;
    iconPack?: string;
    // Simple look for everyone who has not chosen (Configure whole system): plain surfaces, no glass, no motion.
    plainDefault?: boolean;
  };
  calendar: {
    workdays: number[];
    dayStart: string;
    dayEnd: string;
    holidays: { date: string; name: string }[];
  };
  policies: {
    captionsRequired: boolean;
    thumbnailRequired: boolean;
    allowSelfApproval: boolean;
    requireManagerApproval: boolean;
    managerEmergencyRelease: boolean;
    requirePlaybackCheck: boolean;
    autoPauseOtherSessions: boolean;
    requireRawDuration: boolean;
    // How files travel to the next team: a storage link (Drive), an external disk handed over (disk name and
    // folder), or either. Recording: the raw footage to Editing. Editing: master, captions and thumbnail to Uploading.
    recordingTransfer: TransferMode;
    editingTransfer: TransferMode;
  };
  checklists: Record<Stage, ChecklistItem[]>;
  teams: Record<Stage, TeamRules>;
  destinations: { key: string; label: string; requiredByDefault: boolean; active: boolean }[];
  lists: {
    deliverableTypes: { key: string; label: string; codeSuffix: string }[];
    contentTypes: { key: string; label: string }[];
    languages: { code: string; label: string }[];
    terms: string[];
    // Rooms the Recording lead books sessions in.
    studios: string[];
  };
  alerts: {
    dueSoonHours: number;
    blockerAgeHours: number;
    queueAgingDays: number;
    staleSessionHours: number;
    handoffWaitHours: number;
    questionDueHours: number;
  };
  reporting: {
    comparisonWeeks: number;
    minSample: number;
    agingBands: number[];
  };
};

export const DEFAULT_SETTINGS: Settings = {
  workspace: {
    name: "Myseed Content Manager",
    timezone: "Africa/Addis_Ababa",
    weekStartsOn: 1,
    codePrefix: "MY",
    calendarDisplay: "gregorian",
    themePreset: "",
    uiStyle: "studio",
    uiStyles: [],
    motionDefault: "subtle",
    cinematicAllowed: true,
    iconPack: "lucide",
  },
  calendar: {
    workdays: [1, 2, 3, 4, 5],
    dayStart: "08:30",
    dayEnd: "17:30",
    holidays: [],
  },
  policies: {
    captionsRequired: true,
    thumbnailRequired: true,
    allowSelfApproval: false,
    requireManagerApproval: false,
    managerEmergencyRelease: true,
    requirePlaybackCheck: true,
    autoPauseOtherSessions: false,
    requireRawDuration: false,
    recordingTransfer: "either",
    editingTransfer: "either",
  },
  checklists: {
    recording: [
      { key: "presenter_confirmed", label: "Presenter and script confirmed", required: true },
      { key: "audio_check", label: "Audio levels checked on playback", required: true },
      { key: "video_check", label: "Framing, focus and lighting checked", required: true },
      { key: "board_legible", label: "Board or slide content legible", required: false },
      { key: "files_backed_up", label: "Raw files copied to shared storage", required: true },
    ],
    editing: [
      { key: "cuts_reviewed", label: "Cuts reviewed against script", required: true },
      { key: "audio_cleaned", label: "Audio cleaned and normalised", required: true },
      { key: "graphics_checked", label: "Titles, graphics and spelling checked", required: true },
      { key: "captions_synced", label: "Captions synced and proofread", required: false },
      { key: "export_settings", label: "Exported with the standard preset", required: true },
    ],
    uploading: [
      { key: "approved_version", label: "Uploaded version matches approved master", required: true },
      { key: "metadata_mapped", label: "Title, grade, subject and unit metadata mapped", required: true },
      { key: "processing_done", label: "Platform processing finished", required: true },
      { key: "playback_verified", label: "Playback verified end to end", required: true },
      { key: "captions_attached", label: "Captions attached on platform", required: false },
    ],
    publication: [
      { key: "educational_review", label: "Educational accuracy reviewed", required: true },
      { key: "placement_checked", label: "Audience and curriculum placement checked", required: true },
      { key: "thumbnail_title", label: "Thumbnail and public title approved", required: true },
      { key: "release_window", label: "Release window confirmed", required: false },
    ],
  },
  teams: DEFAULT_TEAM_RULES,
  destinations: [
    { key: "myseed_app", label: "Myseed App", requiredByDefault: true, active: true },
    { key: "youtube", label: "YouTube", requiredByDefault: false, active: true },
    { key: "telegram", label: "Telegram channel", requiredByDefault: false, active: true },
  ],
  lists: {
    deliverableTypes: [
      { key: "main_video", label: "Main lesson video", codeSuffix: "" },
      { key: "revision_clip", label: "Revision clip", codeSuffix: "REV" },
      { key: "worked_example", label: "Worked example", codeSuffix: "EX" },
      { key: "worksheet", label: "Worksheet", codeSuffix: "WS" },
    ],
    contentTypes: [
      { key: "lesson_video", label: "Lesson video" },
      { key: "lab_demo", label: "Lab demonstration" },
      { key: "exam_prep", label: "Exam preparation" },
      { key: "short_explainer", label: "Short explainer" },
    ],
    languages: [
      { code: "en", label: "English" },
      { code: "am", label: "Amharic" },
      { code: "om", label: "Afaan Oromo" },
    ],
    terms: ["Term 1", "Term 2"],
    studios: ["Studio A", "Studio B"],
  },
  alerts: {
    dueSoonHours: 48,
    blockerAgeHours: 24,
    queueAgingDays: 5,
    staleSessionHours: 10,
    handoffWaitHours: 24,
    questionDueHours: 48,
  },
  reporting: {
    comparisonWeeks: 4,
    minSample: 5,
    agingBands: [2, 7, 14],
  },
};

// One team's rules, with defaults for anything added since they were saved.
export async function rulesFor(stage: Stage): Promise<TeamRules> {
  return teamRules((await getSettings()).teams, stage);
}

// Settings change rarely; a short cache saves a database round trip on almost every request.
const CACHE_MS = 10_000;
let cache: { at: number; value: Settings } | null = null;

export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value = structuredClone(DEFAULT_SETTINGS) as Settings;
  // One query for every section: on a hosted database each query is a network round trip.
  const rows = new Map(
    (await all<{ key: string; value: string }>("SELECT key, value FROM settings WHERE key LIKE 'cfg.%'")).map((r) => [r.key, r]),
  );
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const row = rows.get(`cfg.${key}`);
    if (row) {
      try {
        const stored = JSON.parse(row.value);
        // Shallow merge keeps newly added defaults when older settings are stored.
        (value as Record<string, unknown>)[key] =
          Array.isArray(stored) ? stored : { ...(value[key] as object), ...stored };
      } catch {
        /* keep default */
      }
    }
  }
  cache = { at: Date.now(), value };
  return value;
}

export async function saveSetting<K extends keyof Settings>(key: K, value: Settings[K], actorId?: string) {
  await run(
        `INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
        `cfg.${key}`,
        JSON.stringify(value),
        nowIso(),
        actorId ?? null,
      );
  cache = null;
}

export async function getMeta(key: string): Promise<string | null> {
  return (await get<{ value: string }>("SELECT value FROM settings WHERE key = ?", `meta.${key}`))?.value ?? null;
}

export async function setMeta(key: string, value: string) {
  await run(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        `meta.${key}`,
        value,
        nowIso(),
      );
}

// Role and team-lead permission matrix (Admin, Roles and permissions). Missing entries fall back to defaults.
const MATRIX_VERSION = 22;
// Version 2 made managers view-only, moved item creation to Admin and the Recording lead, and added sidebar switches.
const V2_MANAGER_REMOVED: Capability[] = ["items.create", "items.plan", "items.close", "work.override", "release.emergency", "import.run", "import.stage"];
const V2_ADMIN_ADDED: Capability[] = ["items.create", "items.plan", "items.close", "import.tracker"];

function migrateMatrix(stored: Partial<Record<Role, Capability[]>>): Partial<Record<Role, Capability[]>> {
  const out: Partial<Record<Role, Capability[]>> = {};
  for (const r of ROLES) {
    const caps = stored[r];
    if (!caps) continue;
    let next = [...caps, ...NAV_CAPABILITIES];
    if (caps.includes("export.run")) next.push("export.report", "export.tracker");
    if (r === "manager") next = next.filter((c) => !V2_MANAGER_REMOVED.includes(c));
    if (r === "admin") next.push(...V2_ADMIN_ADDED);
    out[r] = [...new Set(next)];
  }
  return out;
}

// Version 3 added the Handovers page for everyone and the editorial tools for Admin and team leads.
function migrateV3(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  for (const r of ROLES) if (out[r]) out[r] = [...new Set([...out[r]!, "nav.handovers" as Capability, ...(r === "admin" ? EDITORIAL_CAPABILITIES : [])])];
  for (const st of STAGES) {
    const k = leadKey(st);
    if (out[k]) out[k] = [...new Set([...out[k]!, ...EDITORIAL_CAPABILITIES])];
  }
  return out;
}

// Version 4 added channel creation for Admin, Managers and team leads.
function migrateV4(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  for (const k of ["admin", "manager", ...STAGES.map(leadKey)] as (keyof PermissionMatrix)[]) if (out[k]) out[k] = [...new Set([...out[k]!, "chat.channels" as Capability])];
  return out;
}

// Version 5 added email: Admin sends and manages email, Managers send.
function migrateV5(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  if (out.admin) out.admin = [...new Set([...out.admin, "email.send", "email.manage"] as Capability[])];
  if (out.manager) out.manager = [...new Set([...out.manager, "email.send"] as Capability[])];
  return out;
}

// Version 6 added the department sections and owners. New roles start from their defaults.
function migrateV6(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  if (out.admin) out.admin = [...new Set([...out.admin, "dev.access", "studio.access", "marketing.access", "owners.view", "chat.contact_owners"] as Capability[])];
  if (out.manager) out.manager = [...new Set([...out.manager, "chat.contact_owners"] as Capability[])];
  return out;
}

// v7: the Company overview, for owners, managers and Admin.
function migrateV7(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  for (const r of ["admin", "manager", "owner"] as const) if (out[r]) out[r] = [...new Set([...out[r]!, "company.view"] as Capability[])];
  return out;
}

// v8: team members see only their own work; team leads see the whole workflow; item pages need "items.detail".
const STAFF_HIDDEN: Capability[] = ["nav.overview", "nav.list", "nav.sheet", "nav.board", "nav.calendar", "nav.coverage", "nav.handovers", "export.run", "export.report", "export.tracker", "import.stage"];
function migrateV8(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  for (const r of ["recording", "editing", "uploading"] as const) if (out[r]) out[r] = out[r]!.filter((c) => !STAFF_HIDDEN.includes(c));
  if (out.publication) out.publication = [...new Set([...out.publication.filter((c) => !STAFF_HIDDEN.includes(c) || c === "nav.calendar"), "items.detail"] as Capability[])];
  for (const r of ["admin", "manager", "owner"] as const) if (out[r]) out[r] = [...new Set([...out[r]!, "items.detail"] as Capability[])];
  for (const s of STAGES) {
    const k = leadKey(s);
    if (out[k]) out[k] = [...new Set([...out[k]!, ...NAV_CAPABILITIES, "items.detail", "reports.view", "team.view"] as Capability[])];
  }
  return out;
}

// v9: the HR section. HR roles get their defaults; Admin keeps people records in order without the sensitive fields.
function migrateV9(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  if (out.admin) out.admin = [...new Set([...out.admin, "hr.access", "hr.manage"] as Capability[])];
  return out;
}

// v10: Finance. Owners read finance and approve payroll; the HR Manager prepares payroll.
function migrateV10(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  if (out.owner) out.owner = [...new Set([...out.owner, "finance.view", "finance.owner_approve"] as Capability[])];
  if (out.hr_manager) out.hr_manager = [...new Set([...out.hr_manager, "finance.payroll"] as Capability[])];
  return out;
}

// v11: Attendance, managed by HR and Admin.
function migrateV11(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  for (const r of ["admin", "hr_manager", "hr_officer"] as const) if (out[r]) out[r] = [...new Set([...out[r]!, "attendance.manage"] as Capability[])];
  return out;
}

// v12: Admin sets up how attendance is taken (QR posters, office networks, kiosks); HR keeps the rules.
function migrateV12(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  if (out.admin) out.admin = [...new Set([...out.admin, "attendance.capture"] as Capability[])];
  return out;
}

// Phase 17: performance management for HR managers, owners and Admin.
function migrateV13(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Partial<PermissionMatrix> = { ...stored };
  if (out.admin) out.admin = [...new Set([...out.admin, "perf.library", "perf.view_company"] as Capability[])];
  if (out.hr_manager) out.hr_manager = [...new Set([...out.hr_manager, "perf.library", "perf.view_company"] as Capability[])];
  if (out.owner) out.owner = [...new Set([...out.owner, "perf.view_company"] as Capability[])];
  return out;
}

// v14 (Update 1.2): the customer support permissions for Admin, and the spec's support roles as presets (Customer
// Support Head, Customer Support Supervisor, Call Center Supervisor, Auditor; Finance Head and Finance Staff are the
// existing Finance manager and Accountant roles). Admin can change or remove them in Roles and permissions.
export const SUPPORT_ROLE_PRESETS: Record<string, { label: string; caps: Capability[] }> = {
  support_head: {
    label: "Customer Support Head",
    caps: ["support.lead", "support.conversations_all", "support.assign", "support.delete_messages", "support.agents", "support.analytics", "support.retention", "support.ivr", "support.queues", "support.content", "support.forwarding", "support.recordings", "support.export", "support.requests_setup", "nav.questions", "chat.channels", "email.send"],
  },
  support_supervisor: {
    label: "Customer Support Supervisor",
    caps: ["support.conversations_all", "support.assign", "support.delete_messages", "support.agents", "support.analytics", "support.recordings", "support.queues", "nav.questions", "chat.channels", "email.send"],
  },
  call_center_supervisor: {
    label: "Call Center Supervisor",
    caps: ["support.conversations_all", "support.agents", "support.analytics", "support.recordings", "support.queues", "support.ivr", "nav.questions", "email.send"],
  },
  auditor: {
    label: "Auditor",
    caps: ["support.conversations_all", "support.recordings", "support.analytics", "support.export", "finance.view", "reports.view", "export.run", "nav.questions"],
  },
};
function migrateV14(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Record<string, Capability[]> = { ...(stored as Record<string, Capability[]>) };
  const NEW: Capability[] = ["support.lead", "support.conversations_all", "support.assign", "support.delete_messages", "support.agents", "support.analytics", "support.retention", "support.ivr", "support.queues", "support.content", "support.forwarding", "support.recordings", "support.export", "support.requests_setup", "cms.manage", "cms.sensitive", "cms.export"];
  if (out.admin) out.admin = [...new Set([...out.admin, ...NEW])];
  for (const [key, p] of Object.entries(SUPPORT_ROLE_PRESETS)) if (!out[key]) out[key] = p.caps;
  return out as Partial<PermissionMatrix>;
}

// v15: studio sessions, presenters and the team overview as their own permissions (the Roles and permissions grid
// sets View, Edit, Delete and Update per area); Recording members see their team's overview; the Assistant Manager
// role comes in with its defaults.
function migrateV15(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Record<string, Capability[]> = { ...(stored as Record<string, Capability[]>) };
  const add = (k: string, caps: Capability[]) => out[k] && (out[k] = [...new Set([...out[k]!, ...caps])]);
  add("admin", ["team.overview", "sessions.view", "sessions.book", "sessions.update", "sessions.cancel", "presenters.view", "presenters.register", "presenters.assign", "presenters.remove"]);
  add("manager", ["team.overview", "sessions.view", "presenters.view"]);
  add("recording", ["team.overview"]);
  return out as Partial<PermissionMatrix>;
}

// v16: the Assistant Manager imports nothing unless Admin allows it (Roles and permissions, Import progress).
function migrateV16(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Record<string, Capability[]> = { ...(stored as Record<string, Capability[]>) };
  if (out.assistant_manager) out.assistant_manager = out.assistant_manager.filter((c) => !c.startsWith("import."));
  return out as Partial<PermissionMatrix>;
}

// v17: Curriculum has its own permission. Roles that could open it (Admin, settings or override rights) keep it,
// except the Assistant Manager, who never has Curriculum unless Admin ticks it.
function migrateV17(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Record<string, Capability[]> = { ...(stored as Record<string, Capability[]>) };
  for (const [k, caps] of Object.entries(out)) {
    if (!Array.isArray(caps) || k === "assistant_manager") continue;
    if (caps.some((c) => c === "users.manage" || c === "settings.manage" || c === "work.override")) out[k] = [...new Set([...caps, "curriculum.manage" as Capability])];
  }
  return out as Partial<PermissionMatrix>;
}

// v18: the Assistant Manager follows production read only and runs studio sessions and presenters: back to exactly
// that (no planning, imports, bulk work or settings that were ticked for it). Admin can add rights again later.
function migrateV18(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Record<string, Capability[]> = { ...(stored as Record<string, Capability[]>) };
  if (out.assistant_manager) out.assistant_manager = [...DEFAULT_PERMISSIONS.assistant_manager];
  return out as Partial<PermissionMatrix>;
}

// v19: Sales and Operations get their own sections (they borrowed the owners' Company overview, which made the
// sidebar treat them as owners and hid their department); Operations may manage people (Admin chooses the scope);
// everyone gets the Tools hub (Admin narrows it per app and role in Admin, Tools); Admin gets the new rights.
function migrateV19(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Record<string, Capability[]> = { ...(stored as Record<string, Capability[]>) };
  const swap = (k: string, add: Capability[]) => out[k] && (out[k] = [...new Set([...out[k]!.filter((c) => c !== "company.view"), ...add])]);
  swap("sales", ["sales.access"]);
  swap("operations", ["operations.access"]);
  if (out.admin) out.admin = [...new Set([...out.admin, "sales.access", "operations.access", "people.operations", "tools.use", "tools.letterhead"] as Capability[])];
  for (const [k, caps] of Object.entries(out)) if (Array.isArray(caps) && !k.startsWith("lead.") && !caps.includes("tools.use")) out[k] = [...caps, "tools.use"];
  return out as Partial<PermissionMatrix>;
}

// v20: Correspondence (official numbered letters). Admin gets everything; leaders and the chief officers write; the
// CEO and Admin issue; auditors read the trail. Admin changes any of it in Roles & permissions.
export const CORR_DEFAULTS: Record<string, Capability[]> = {
  admin: ["corr.create", "corr.issue", "corr.view_all", "corr.directory", "corr.admin", "corr.audit", "corr.template", "corr.stamp", "corr.workflow"],
  ceo: ["corr.create", "corr.issue", "corr.view_all", "corr.directory", "corr.audit", "corr.stamp"],
  cfo: ["corr.create", "corr.directory"],
  cto: ["corr.create", "corr.directory"],
  cedo: ["corr.create", "corr.directory"],
  coo: ["corr.create", "corr.directory"],
  owner: ["corr.view_all", "corr.audit"],
  manager: ["corr.create", "corr.directory"],
  hr_manager: ["corr.create", "corr.directory"],
  finance_manager: ["corr.create", "corr.directory"],
  operations: ["corr.create", "corr.directory"],
  auditor: ["corr.view_all", "corr.audit"],
};
function migrateV20(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Record<string, Capability[]> = { ...(stored as Record<string, Capability[]>) };
  for (const [k, caps] of Object.entries(CORR_DEFAULTS)) if (out[k]) out[k] = [...new Set([...out[k]!, ...caps])];
  return out as Partial<PermissionMatrix>;
}

// v21: the Daily Parent Call Tracker. Sales agents log their calls, Operations imports and assigns, the COO sees the
// dashboard, Admin has all four (Admin gives them to anyone else in Roles and permissions or Access by group).
const SALESCALLS_DEFAULTS: Record<string, Capability[]> = {
  admin: ["salescalls.log", "salescalls.manage", "salescalls.dashboard", "salescalls.setup"],
  sales: ["salescalls.log"],
  operations: ["salescalls.manage"],
  coo: ["salescalls.dashboard"],
};
function migrateV21(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Record<string, Capability[]> = { ...(stored as Record<string, Capability[]>) };
  for (const [k, caps] of Object.entries(SALESCALLS_DEFAULTS)) if (out[k]) out[k] = [...new Set([...out[k]!, ...caps])];
  return out as Partial<PermissionMatrix>;
}

// v22: the COO has every right the Operations role (the operations team lead's) and the Owner role have, as saved
// now (Admin's own changes to those two roles included), and all of Parent calls but logging calls.
function migrateV22(stored: Partial<PermissionMatrix>): Partial<PermissionMatrix> {
  const out: Record<string, Capability[]> = { ...(stored as Record<string, Capability[]>) };
  const pick = (k: string) => out[k] ?? (DEFAULT_PERMISSIONS as Record<string, Capability[]>)[k] ?? [];
  out.coo = [...new Set<Capability>([...pick("coo"), ...pick("operations"), ...pick("owner"), "salescalls.dashboard", "salescalls.manage", "salescalls.setup"])];
  return out as Partial<PermissionMatrix>;
}

// Read on every request (signed-in user's permissions), so cached briefly; concurrent callers share one query.
let matrixCache: { at: number; value: Promise<PermissionMatrix> } | null = null;

export function getPermissionMatrix(): Promise<PermissionMatrix> {
  if (matrixCache && Date.now() - matrixCache.at < CACHE_MS) return matrixCache.value;
  const value = loadPermissionMatrix();
  matrixCache = { at: Date.now(), value };
  value.catch(() => (matrixCache = null));
  return value;
}

async function loadPermissionMatrix(): Promise<PermissionMatrix> {
  const row = await get<{ value: string }>("SELECT value FROM settings WHERE key = 'cfg.permissions'");
  let stored: any = {};
  try {
    stored = row ? JSON.parse(row.value) : {};
  } catch {
    stored = {};
  }
  const version = stored._v ?? 1;
  if (version < 2) stored = migrateMatrix(stored);
  if (version < 3) stored = migrateV3(stored);
  if (version < 4) stored = migrateV4(stored);
  if (version < 5) stored = migrateV5(stored);
  if (version < 6) stored = migrateV6(stored);
  if (version < 7) stored = migrateV7(stored);
  if (version < 8) stored = migrateV8(stored);
  if (version < 9) stored = migrateV9(stored);
  if (version < 10) stored = migrateV10(stored);
  if (version < 11) stored = migrateV11(stored);
  if (version < 12) stored = migrateV12(stored);
  if (version < 13) stored = migrateV13(stored);
  if (version < 14) stored = migrateV14(stored);
  if (version < 15) stored = migrateV15(stored);
  if (version < 16) stored = migrateV16(stored);
  if (version < 17) stored = migrateV17(stored);
  if (version < 18) stored = migrateV18(stored);
  if (version < 19) stored = migrateV19(stored);
  if (version < 20) stored = migrateV20(stored);
  if (version < 21) stored = migrateV21(stored);
  if (version < 22) stored = migrateV22(stored);
  const keys = [...new Set([...ROLES, ...STAGES.map(leadKey), ...Object.keys(stored).filter(k => /^[a-z][a-z0-9_]{1,39}$/.test(k) && Array.isArray((stored as Record<string, unknown>)[k]))])] as (keyof PermissionMatrix)[];
  const defaults: PermissionMatrix = { ...DEFAULT_PERMISSIONS, ...DEFAULT_LEAD_PERMISSIONS };
  for (const [k, caps] of Object.entries(CORR_DEFAULTS)) if (defaults[k]) defaults[k] = [...new Set([...defaults[k]!, ...caps])];
  return Object.fromEntries(keys.map((k) => [k, stored[k] ?? defaults[k]])) as PermissionMatrix;
}

export async function savePermissionMatrix(matrix: PermissionMatrix, actorId?: string) {
  await run(
    `INSERT INTO settings (key, value, updated_at, updated_by) VALUES ('cfg.permissions', ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    JSON.stringify({ ...matrix, _v: MATRIX_VERSION }),
    nowIso(),
    actorId ?? null,
  );
  matrixCache = null;
  (await import("./auth")).forgetFastViewers();
}
