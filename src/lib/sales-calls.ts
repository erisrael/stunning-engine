// Daily Parent Call Tracker: the vocabulary of the MySeed Academy Daily Parent Call Tracker (v5) workbook
// (docs/files/MySeedAcademy_Daily_Parent_Call_Tracker-v5.xlsx), the call form Admin sets up, and the rules the
// server and the pages share (phone numbers, amounts, the follow-up flag, sharing a list between agents).
// Used by both the server and the browser: no server imports here.

import { phoneKey } from "./chapa";

export { phoneKey };

// ---------------------------------------------------------------------------
// The workbook's dropdown lists (Daily Parent Call Log), exactly as written there.
// ---------------------------------------------------------------------------

export const CALL_RESULTS = ["Answered", "No Answer", "Switched Off", "Wrong Number", "Call Back Later"] as const;
// Picked up means Answered (Weekly Summary, Picked Up). Every other result is the reason it was not picked up.
export const PICKED_UP = "Answered";
export const GRADES = ["Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"] as const;
export const HEARD_FROM = ["TikTok", "Telegram Channel", "Facebook Ad", "Instagram", "YouTube", "TV / Radio", "Friend / Word of Mouth", "School Referral", "Other"] as const;
export const REASONS_NOT_STARTED = ["App Navigation Issue", "Student Reg. Problem", "Lack of Info", "Payment / Price Query", "No Time / Busy", "Other"] as const;
export const YES_NO = ["Yes", "No"] as const;
export const PLANS = ["3 Months", "6 Months", "1 Year", "None"] as const;
export const FINISH_TOGETHER = ["Completed Together", "Assisting Now", "In Progress / Pending", "Call Postponed", "Declined"] as const;
export const OUTCOMES = ["Closed - Won", "Payment Pending", "Follow-up Required", "Callback Scheduled", "Closed - Lost", "No Contact"] as const;
export const REASONS_LOST = ["Too Expensive", "Prefers In-Person Tutoring", "No Internet / Data", "Not Interested", "Already Has Tutor", "Will Decide Later", "Other"] as const;

export const WON = "Closed - Won";
export const LOST = "Closed - Lost";
export const CLOSED_OUTCOMES: readonly string[] = [WON, LOST];

// Who the CMS registered: a student or a parent. A list can hold one kind or both (mixed, with a column saying which).
export const REGISTERED_AS = ["parent", "student"] as const;
export type RegisteredAs = (typeof REGISTERED_AS)[number];
export const REGISTERED_AS_LABEL: Record<RegisteredAs, string> = { parent: "Parent", student: "Student" };
export const LIST_KINDS = ["parent", "student", "mixed"] as const;
export type ListKind = (typeof LIST_KINDS)[number];
export const LIST_KIND_LABEL: Record<ListKind, string> = { parent: "Parent list", student: "Student list", mixed: "Mixed list (a Registered as column says which)" };

// A contact's place: on an agent's list (open), waiting for Operations after an unanswered call (unpicked), or done.
export const CONTACT_STATUSES = ["open", "unpicked", "closed"] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];
export const CONTACT_STATUS_LABEL: Record<ContactStatus, string> = { open: "To call", unpicked: "Unpicked", closed: "Closed" };

// ---------------------------------------------------------------------------
// The call form. Every question of the workbook is a built-in field (it has its own column, so the dashboard can
// count it); Admin renames, reorders, hides, requires, edits the choices and adds questions of their own.
// ---------------------------------------------------------------------------

export type FieldType = "select" | "number" | "date" | "text" | "longtext";
export type CallField = {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  required: boolean;
  visible: boolean;
  builtIn: boolean;
  // The script step it belongs to (Call Script Reference), shown as a heading in the form and the wizard.
  step?: string;
  help?: string;
  // Shown only when another field has one of these values (empty: always).
  showWhen?: { field: string; in: string[] } | null;
};

// Built-in field keys, matching the call_attempts columns.
export const BUILTIN_KEYS = ["call_result", "children", "grade", "heard_from", "reason_not_started", "benefits_explained", "plan_offered", "demo_offered", "finish_together", "plan_chosen", "outcome", "reason_lost", "follow_up_date", "notes"] as const;
export type BuiltinKey = (typeof BUILTIN_KEYS)[number];

const answered = { field: "call_result", in: [PICKED_UP] };

export const DEFAULT_FIELDS: CallField[] = [
  { key: "call_result", label: "Call Result", type: "select", options: [...CALL_RESULTS], required: true, visible: true, builtIn: true, step: "Step 1: Greeting", help: "Anything but Answered is the reason the call was not picked up." },
  { key: "children", label: "Number of Children", type: "number", required: false, visible: true, builtIn: true, step: "Step 2: Grade and source", showWhen: answered },
  { key: "grade", label: "Student Grade / Level", type: "select", options: [...GRADES], required: false, visible: true, builtIn: true, step: "Step 2: Grade and source", showWhen: answered },
  { key: "heard_from", label: "Where Did You Hear About Us?", type: "select", options: [...HEARD_FROM], required: false, visible: true, builtIn: true, step: "Step 2: Grade and source", showWhen: answered },
  { key: "reason_not_started", label: "Step 3: Reason for Not Starting", type: "select", options: [...REASONS_NOT_STARTED], required: false, visible: true, builtIn: true, step: "Step 3: Why they have not started", showWhen: answered },
  { key: "benefits_explained", label: "Step 4: App Benefits Explained?", type: "select", options: [...YES_NO], required: false, visible: true, builtIn: true, step: "Step 4: Benefits", showWhen: answered },
  { key: "plan_offered", label: "Step 5: Plan Offered", type: "select", options: [...PLANS], required: false, visible: true, builtIn: true, step: "Step 5: Plans", showWhen: answered },
  { key: "demo_offered", label: "Step 5b: Free Demo / App Preview Offered?", type: "select", options: [...YES_NO], required: false, visible: true, builtIn: true, step: "Step 5: Plans", showWhen: answered },
  { key: "finish_together", label: "Step 6: Let Me Finish It For You", type: "select", options: [...FINISH_TOGETHER], required: false, visible: true, builtIn: true, step: "Step 6: Closing together", showWhen: answered },
  { key: "plan_chosen", label: "Plan Chosen", type: "select", options: [...PLANS], required: false, visible: true, builtIn: true, step: "Step 7: Confirmation", showWhen: answered },
  { key: "outcome", label: "Call Outcome / Status", type: "select", options: [...OUTCOMES], required: true, visible: true, builtIn: true, step: "Step 7: Confirmation" },
  { key: "reason_lost", label: "Reason Lost", type: "select", options: [...REASONS_LOST], required: false, visible: true, builtIn: true, step: "Step 7: Confirmation", showWhen: { field: "outcome", in: [LOST] } },
  { key: "follow_up_date", label: "Follow-up Date", type: "date", required: false, visible: true, builtIn: true, step: "Step 7: Confirmation", help: "Every 'I will think about it' gets a follow-up date before the call ends." },
  { key: "notes", label: "Notes & Next Steps", type: "longtext", required: false, visible: true, builtIn: true, step: "Step 7: Confirmation" },
];

// The three ways to fill the form: one row like the Excel log, the whole form on one page, or one question at a
// time with Next.
export const LAYOUTS = ["sheet", "form", "wizard"] as const;
export type CallLayout = (typeof LAYOUTS)[number];
export const LAYOUT_LABEL: Record<CallLayout, string> = { sheet: "Sheet (like the Excel log)", form: "Form", wizard: "Step by step (one question, then Next)" };

// Pricing & Offers sheet.
export type PlanPrice = { plan: string; months: number; price: number; oldMonthly: number };
export const DEFAULT_PRICES: PlanPrice[] = [
  { plan: "3 Months", months: 3, price: 1000, oldMonthly: 399 },
  { plan: "6 Months", months: 6, price: 2040, oldMonthly: 399 },
  { plan: "1 Year", months: 12, price: 3360, oldMonthly: 399 },
];
export const DEFAULT_PRICE_NOTE = "Note: the old 399 ETB monthly plan was stopped. The 1-year plan is 30% off 4,800 ETB; the 6-month plan is about 15% off.";
export const DEFAULT_TIPS = [
  "Offer the 1-year plan first: it has the lowest monthly cost (280 ETB), then step down to 6 months, then 3 months.",
  "If the parent says it is expensive, point out the per-month price and that the 3-month plan is just 1,000 ETB.",
  "Always offer the free app preview for the child's grade before asking for payment (Step 5b).",
  "Every 'I will think about it' must get a follow-up date in the log before ending the call.",
];

// Call Script Reference sheet (Standard Operating Procedure for Call Center Agents).
export type ScriptStep = { step: string; title: string; script: string; objective: string };
export const DEFAULT_SCRIPT: ScriptStep[] = [
  { step: "ደረጃ 1", title: "ሰላምታ እና መግቢያ", script: "ሰላም፣ እንደምን አሉ? ስሜ ___ ይባላል። ከMy Seed Academy ነው የምደውለው። ከዚህ በፊት በMy Seed Academy መተግበሪያ ላይ ተመዝግበው ነበር። ትምህርቱን ለመጀመር እገዛ ያስፈልግዎት እንደሆነ ለመጠየቅ ነው። ለሁለት ደቂቃ ማነጋገር እችላለሁ?", objective: "Introduce yourself clearly and ask if they have 2 minutes." },
  { step: "ደረጃ 2 & መረጃ የት አገኙ?", title: "የተማሪው ክፍል እና የመረጃ ምንጭ", script: "ልጅዎ ስንተኛ ክፍል ነው? (ስንት ልጆች አልዎት?) ስለ My Seed Academy መረጃ/ትምህርቱን ከየት አገኙት? (TikTok / Telegram / Facebook / YouTube...)", objective: "Identify student grade, number of children, and ask where they got information about us." },
  { step: "ደረጃ 3", title: "ያልጀመሩበትን ምክንያት መረዳት", script: "በMy Seed Academy ተመዝግበዋል፣ ነገር ግን ትምህርቱን እስካሁን አልጀመሩም። ለመጀመር ያልቻሉበት ዋና ምክንያት ምንድን ነው?\n- መተግበሪያውን መጠቀም አልቻሉም?\n- ልጅዎን ማስመዝገብ አልቻሉም?\n- ስለ ትምህርቱ በቂ መረጃ አላገኙም?\n- ወይስ ስለ ክፍያው ጥያቄ አለዎት?", objective: "Listen actively and identify the exact roadblock." },
  { step: "ደረጃ 4", title: "የMy Seed Academy ጥቅምን ማስረዳት", script: "My Seed Academy ከ5ኛ እስከ 12ኛ ክፍል ላሉ ተማሪዎች የተዘጋጀ የትምህርት መተግበሪያ ነው። ከመምህር ዳኒ እና ከሌሎች ልምድ ካላቸው መምህራን ጋር በቪዲዮ ትምህርቶች፣ በማስታወሻዎች እና በመልመጃ ጥያቄዎች መማር ይቻላል። ልጅዎ በትምህርት ቤት የተማረውን በቤት ውስጥ እንዲከልስ ይረዳዋል።", objective: "Explain benefits relevant ONLY to the student's grade." },
  { step: "ደረጃ 5", title: "የክፍያ እቅድ ማቅረብ", script: "የMy Seed Academy የትምህርት እቅዶች፡ የ1 ዓመት እቅድ 3,360 ብር (በወር 280 ብር ብቻ)፣ የ6 ወር እቅድ 2,040 ብር፣ እና የ3 ወር እቅድ 1,000 ብር ነው። ከመክፈልዎ በፊት ለልጅዎ ክፍል የሚገኙትን ትምህርቶች ነጻ ማየት ይችላሉ።", objective: "Present all 3 plans, starting with the 1-year plan (best value), then 6 months, then 3 months. Offer the free app preview. Log the plan offered and the demo offer in the tracker." },
  { step: "ደረጃ 6", title: "ሽያጩን መዝጋት (አብሮ መጨረስ)", script: "በMy Seed Academy መተግበሪያ ላይ የክፍያ ሂደቱን እንዲጨርሱ አሁን ልርዳዎት? አፑን ከፍተው ከሆነ የሚቀጥለውን ደረጃ አብረን እንመልከት።", objective: "Active assisted closure — guide the parent step-by-step through closing the transaction." },
  { step: "ደረጃ 7", title: "ማረጋገጫ እና ማጠናቀቂያ", script: "እናመሰግናለን! ክፍያዎ በስርዓታችን መረጋገጡን እንመልከት። ከዚያም ትምህርቱን እንዴት መጀመር እንደሚችሉ እናሳይዎታለን።\nለተጨማሪ እገዛ፡ በዚህ ስልክ የደወሉልን።", objective: "Confirm system verification and provide direct helpline contact." },
];

export type CallConfig = {
  fields: CallField[];
  // Layouts agents may use, and the one a new agent starts with. Agents pick theirs when more than one is on.
  layouts: CallLayout[];
  defaultLayout: CallLayout;
  prices: PlanPrice[];
  priceNote: string;
  tips: string[];
  script: ScriptStep[];
  // Days with no call before an open contact's agent is reminded (0: never).
  staleDays: number;
};

export const DEFAULT_CALL_CONFIG: CallConfig = {
  fields: DEFAULT_FIELDS,
  layouts: [...LAYOUTS],
  defaultLayout: "form",
  prices: DEFAULT_PRICES,
  priceNote: DEFAULT_PRICE_NOTE,
  tips: DEFAULT_TIPS,
  script: DEFAULT_SCRIPT,
  staleDays: 0,
};

// Admin's saved form merged over the defaults: built-in fields always exist (in Admin's order), unknown keys of
// Admin's own questions are kept, nothing malformed passes.
export function cleanCallConfig(input: unknown): CallConfig {
  const v = (input && typeof input === "object" ? input : {}) as Partial<CallConfig>;
  const str = (x: unknown, max: number) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const list = (x: unknown) => (Array.isArray(x) ? [...new Set(x.map((o) => str(o, 80)).filter(Boolean))].slice(0, 60) : undefined);
  const byKey = new Map(DEFAULT_FIELDS.map((f) => [f.key, f]));
  const out: CallField[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(v.fields) ? v.fields : []) {
    const r = (raw ?? {}) as Partial<CallField>;
    const key = str(r.key, 40).toLowerCase().replace(/[^a-z0-9_]/g, "_");
    if (!key || seen.has(key)) continue;
    const base = byKey.get(key);
    const type: FieldType = base ? base.type : (["select", "number", "date", "text", "longtext"] as const).includes(r.type as FieldType) ? (r.type as FieldType) : "text";
    const options = type === "select" ? list(r.options) ?? base?.options ?? [] : undefined;
    // The two fields the tracker cannot work without stay visible and required.
    const core = key === "call_result" || key === "outcome";
    const showWhen = r.showWhen === null ? null : r.showWhen && typeof r.showWhen === "object" ? { field: str(r.showWhen.field, 40), in: list(r.showWhen.in) ?? [] } : base?.showWhen ?? null;
    out.push({
      key,
      label: str(r.label, 120) || base?.label || key,
      type,
      ...(options ? { options } : {}),
      required: core ? true : !!(r.required ?? base?.required),
      visible: core ? true : r.visible !== false,
      builtIn: !!base,
      step: str(r.step ?? base?.step, 80) || undefined,
      help: str(r.help ?? base?.help, 300) || undefined,
      showWhen: showWhen && showWhen.field && showWhen.in.length ? showWhen : null,
    });
    seen.add(key);
  }
  for (const f of DEFAULT_FIELDS) if (!seen.has(f.key)) out.push(f);
  const layouts = (Array.isArray(v.layouts) ? v.layouts : []).filter((l): l is CallLayout => (LAYOUTS as readonly string[]).includes(l as string));
  const lay = layouts.length ? [...new Set(layouts)] : [...LAYOUTS];
  const prices = Array.isArray(v.prices)
    ? v.prices
        .map((p) => ({ plan: str(p?.plan, 40), months: Math.max(1, Math.round(Number(p?.months) || 0)), price: Math.max(0, Number(p?.price) || 0), oldMonthly: Math.max(0, Number(p?.oldMonthly) || 0) }))
        .filter((p) => p.plan && p.price > 0)
    : DEFAULT_PRICES;
  const script = Array.isArray(v.script)
    ? v.script.map((s) => ({ step: str(s?.step, 80), title: str(s?.title, 160), script: String(s?.script ?? "").trim().slice(0, 4000), objective: String(s?.objective ?? "").trim().slice(0, 1000) })).filter((s) => s.step || s.title || s.script)
    : DEFAULT_SCRIPT;
  return {
    fields: out,
    layouts: lay,
    defaultLayout: lay.includes(v.defaultLayout as CallLayout) ? (v.defaultLayout as CallLayout) : lay[0],
    prices: prices.length ? prices : DEFAULT_PRICES,
    priceNote: v.priceNote === undefined ? DEFAULT_PRICE_NOTE : String(v.priceNote).trim().slice(0, 1000),
    tips: Array.isArray(v.tips) ? v.tips.map((t) => String(t).trim().slice(0, 500)).filter(Boolean).slice(0, 20) : DEFAULT_TIPS,
    script,
    staleDays: Math.max(0, Math.min(60, Math.round(Number(v.staleDays ?? 0) || 0))),
  };
}

// Is a field asked, given what has been answered so far?
export function fieldShown(f: CallField, answers: Record<string, unknown>) {
  if (!f.visible) return false;
  if (!f.showWhen) return true;
  return f.showWhen.in.includes(String(answers[f.showWhen.field] ?? ""));
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

// Ethiopian mobile numbers: 09…/07… (10 digits), 9…/7… (9 digits) or +251/251 followed by 9…/7….
export function phoneValid(raw: unknown) {
  const d = String(raw ?? "").replace(/\D/g, "");
  return /^(251|0)?[79]\d{8}$/.test(d);
}
// As the workbook writes them: 0911223344.
export function phoneLocal(raw: unknown) {
  const d = String(raw ?? "").replace(/\D/g, "");
  return phoneValid(d) ? `0${d.slice(-9)}` : String(raw ?? "").trim();
}

// Amount (ETB): the price of the plan chosen (the workbook's formula), else nothing.
export function amountFor(plan: string | null | undefined, prices: PlanPrice[] = DEFAULT_PRICES): number | null {
  const p = prices.find((x) => x.plan === plan);
  return p ? p.price : null;
}

// Follow-up Flag, as the workbook works it out: Done for closed outcomes, else OVERDUE, Due today or Upcoming.
export type FollowFlag = "" | "Done" | "OVERDUE" | "Due today" | "Upcoming";
export function followUpFlag(date: string | null | undefined, outcome: string | null | undefined, today: string): FollowFlag {
  if (!date) return "";
  if (outcome && CLOSED_OUTCOMES.includes(outcome)) return "Done";
  const d = date.slice(0, 10);
  return d < today ? "OVERDUE" : d === today ? "Due today" : "Upcoming";
}

// Where a contact goes after a call: closed outcomes close it; an unanswered call puts it on the Unpicked list
// (Operations sends it back to be called again); anything else stays on the agent's list.
export function statusAfterCall(callResult: string, outcome: string | null | undefined): ContactStatus {
  if (outcome && CLOSED_OUTCOMES.includes(outcome)) return "closed";
  if (callResult !== PICKED_UP) return "unpicked";
  return "open";
}

// Sharing contacts between agents. Auto: everyone gets the same number; the remainder goes one each to the agents
// with the lightest load (their open contacts now, when considerLoad), ties in the order given. Returns
// contactId -> agentId.
export function distributeEvenly(contactIds: string[], agentIds: string[], currentLoad: Record<string, number> = {}, considerLoad = false): Map<string, string> {
  const out = new Map<string, string>();
  if (!agentIds.length) return out;
  const agents = [...new Set(agentIds)];
  const base = Math.floor(contactIds.length / agents.length);
  let extra = contactIds.length - base * agents.length;
  const order = agents.map((a, i) => ({ a, i, load: considerLoad ? currentLoad[a] ?? 0 : 0 })).sort((x, y) => x.load - y.load || x.i - y.i);
  const share = new Map(agents.map((a) => [a, base]));
  for (const o of order) {
    if (!extra) break;
    share.set(o.a, share.get(o.a)! + 1);
    extra--;
  }
  // Round-robin through the agents so each one's contacts are spread across the list, not one block.
  const left = new Map(share);
  let k = 0;
  for (const c of contactIds) {
    for (let tries = 0; tries < agents.length; tries++) {
      const a = agents[k++ % agents.length];
      if (left.get(a)! > 0) {
        left.set(a, left.get(a)! - 1);
        out.set(c, a);
        break;
      }
    }
  }
  return out;
}

// Manual: a number per agent, taken in list order. Contacts beyond the total stay unassigned.
export function distributeByCounts(contactIds: string[], counts: Record<string, number>): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  for (const [agent, n] of Object.entries(counts)) {
    const take = Math.max(0, Math.floor(Number(n) || 0));
    for (let j = 0; j < take && i < contactIds.length; j++) out.set(contactIds[i++], agent);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Import columns: the headings a CMS export or the template may use for each piece.
// ---------------------------------------------------------------------------

export const IMPORT_COLUMNS = [
  { key: "registered_as", label: "Registered as", aliases: ["registered as", "registered", "type", "account type", "role", "parent or student", "parent/student"] },
  { key: "student_name", label: "Student Name", aliases: ["student name", "student", "child name", "student full name", "name of student"] },
  { key: "parent_name", label: "Parent Name", aliases: ["parent name", "parent", "guardian", "guardian name", "parent full name"] },
  { key: "phone", label: "Phone Number", aliases: ["phone number", "phone", "parent phone", "mobile", "phone 1", "telephone", "contact", "parent phone number"] },
  { key: "phone_alt", label: "Phone Number 2", aliases: ["phone number 2", "phone 2", "second phone", "other phone", "alternative phone", "alt phone", "student phone"] },
  { key: "grade", label: "Student Grade / Level", aliases: ["student grade / level", "grade", "student grade", "level", "class"] },
  { key: "children", label: "Number of Children", aliases: ["number of children", "children", "no. of children", "kids"] },
] as const;
export type ImportKey = (typeof IMPORT_COLUMNS)[number]["key"];

const headKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9/ ]+/g, " ").replace(/\s+/g, " ").trim();
// Heading -> field, for the headings of a file. Unmatched headings are kept as the contact's other details.
export function matchHeadings(headings: string[]): Record<string, ImportKey | null> {
  const out: Record<string, ImportKey | null> = {};
  const used = new Set<string>();
  for (const h of headings) {
    const k = headKey(h);
    const col = IMPORT_COLUMNS.find((c) => !used.has(c.key) && (c.aliases as readonly string[]).includes(k));
    out[h] = col ? col.key : null;
    if (col) used.add(col.key);
  }
  return out;
}

// "Grade 8", "8", "G8", "grade8" -> "Grade 8" (when it is one of the workbook's grades), else as written.
export function cleanGrade(raw: unknown) {
  const s = String(raw ?? "").trim();
  const m = s.match(/(\d{1,2})/);
  const g = m ? `Grade ${Number(m[1])}` : "";
  return (GRADES as readonly string[]).includes(g) ? g : s.slice(0, 40);
}

// "Parent", "P", "Guardian" -> parent; "Student", "S", "Child" -> student; else null.
export function cleanRegisteredAs(raw: unknown): RegisteredAs | null {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return null;
  if (/^(p|parent|guardian|father|mother|ወላጅ)/.test(s)) return "parent";
  if (/^(s|student|child|pupil|ተማሪ)/.test(s)) return "student";
  return null;
}
