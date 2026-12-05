// Shared domain vocabulary used by both the server and the client.

// Production roles first, then the department roles (Phase 5). Department positions (head, lead, member) are set in Admin.
export const ROLES = ["recording", "editing", "uploading", "publication", "manager", "assistant_manager", "admin", "owner", "developer", "content", "marketing", "hr_manager", "hr_officer", "finance_manager", "accountant", "support", "sales", "operations", "ceo", "cfo", "cto", "cedo", "coo"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  recording: "Recording",
  editing: "Editing",
  uploading: "Uploading",
  publication: "Publication",
  manager: "Manager",
  assistant_manager: "Assistant Manager",
  admin: "Admin",
  owner: "Owner",
  developer: "Developer",
  content: "Content (Studio)",
  marketing: "Marketing",
  hr_manager: "HR Manager",
  hr_officer: "HR Officer",
  finance_manager: "Finance Manager",
  accountant: "Accountant",
  support: "Customer Support",
  sales: "Sales & Outreach",
  operations: "Operations",
  ceo: "Chief Executive Officer (CEO)",
  cfo: "Chief Financial Officer (CFO)",
  cto: "Chief Technology Officer (CTO)",
  cedo: "Chief Education & Development Officer (CEDO)",
  coo: "Chief Operations Officer (COO)",
};

// The chief officers sit beside the owners: company-wide sight, managed by Admin and the Operations head.
export const CHIEF_ROLES = ["ceo", "cfo", "cto", "cedo", "coo"] as const satisfies readonly Role[];

// Labels of roles that are not built in (presets and roles Admin created), so a role never shows blank or as a raw key.
export const PRESET_ROLE_LABELS: Record<string, string> = {
  support_head: "Customer Support Head",
  support_supervisor: "Customer Support Supervisor",
  call_center_supervisor: "Call Center Supervisor",
  auditor: "Auditor",
};
const customRoleLabels: Record<string, string> = {};
// The server and the browser register Admin's role names here (Roles and permissions) so roleLabel finds them.
export function registerRoleLabels(labels: Record<string, string>) {
  Object.assign(customRoleLabels, labels);
}
export function roleLabel(role: string | null | undefined): string {
  if (!role) return "";
  return customRoleLabels[role] || ROLE_LABELS[role as Role] || PRESET_ROLE_LABELS[role] || role.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());
}

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  recording: "Records sessions and logs camera codes for each part.",
  editing: "Edits footage and delivers the master, captions and thumbnail.",
  uploading: "Uploads approved masters to each destination and verifies playback.",
  publication: "Reviews, schedules and confirms releases.",
  manager: "Plans work, assigns owners, sets deadlines and follows delivery.",
  assistant_manager: "Follows production read only (no editing or status changes); books studio sessions and registers and assigns teachers.",
  admin: "Manages people, roles, permissions, access and workspace data.",
  owner: "Company owner: sees stats and reports from every department.",
  developer: "Dev team: projects, milestones and tasks in Dev.",
  content: "Studio: notes, exams, question bank and flash cards.",
  marketing: "Marketing: campaigns, content calendar, tasks and KPIs.",
  hr_manager: "HR: employee records including salary and ID details, approvals, cases and HR settings.",
  hr_officer: "HR: employee records, documents, equipment and day-to-day people operations.",
  finance_manager: "Finance: approves payments, payroll checks, budgets, and closes periods.",
  accountant: "Finance: records bills, invoices, payments and claims, and prepares reports.",
  support: "Customer support: manages support desk, live inquiries, tickets, feedback and student communication.",
  sales: "Sales: drives student enrollments, school partnerships, subscription growth and corporate outreach.",
  operations: "Operations: coordinates logistics, hardware devices, office inventory and operational readiness. The Operations head manages the people of the departments Admin chooses.",
  ceo: "Chief Executive Officer: company-wide overview, every department's dashboard and reports (read only unless Admin adds rights).",
  cfo: "Chief Financial Officer: company overview plus finance reports, approvals and payroll sign-off.",
  cto: "Chief Technology Officer: company overview plus the Dev team, releases and integrations.",
  cedo: "Chief Education & Development Officer: company overview plus production, curriculum, Studio and performance.",
  coo: "Chief Operations Officer: company overview plus Operations, production delivery, teams and performance (read only unless Admin adds rights).",
};

// Capabilities that can be granted per role in Admin, Roles and permissions.
export const CAPABILITIES = [
  { key: "items.create", label: "Create new items (New item)", group: "Production" },
  { key: "items.plan", label: "Edit planning fields, owners and deadlines", group: "Production" },
  { key: "items.close", label: "Archive, cancel and restore items", group: "Production" },
  { key: "work.override", label: "Edit any stage's data (override owners)", group: "Production" },
  { key: "release.emergency", label: "Emergency release without the Publication role", group: "Production" },
  { key: "team.overview", label: "Their team's overview: what is recorded, in progress, sent back to redo, and who is on what (read only)", group: "Production" },
  { key: "sessions.view", label: "See every studio session (read only)", group: "Studio sessions" },
  { key: "sessions.book", label: "Book new studio sessions (and import them)", group: "Studio sessions" },
  { key: "sessions.update", label: "Move and change studio sessions, and mark them recorded or booked again", group: "Studio sessions" },
  { key: "sessions.cancel", label: "Cancel and delete studio sessions", group: "Studio sessions" },
  { key: "presenters.view", label: "See the teachers list and their recordings", group: "Teachers" },
  { key: "presenters.register", label: "Register teachers and edit their details, grades and courses, and releases", group: "Teachers" },
  { key: "presenters.assign", label: "Assign teachers to departments and studio sessions, and map recordings to teachers", group: "Teachers" },
  { key: "presenters.remove", label: "Take teachers off the list (mark them inactive)", group: "Teachers" },
  { key: "import.run", label: "Run planning and curriculum imports", group: "Import and export" },
  { key: "import.stage", label: "Import progress for their own stage (CSV, Excel, JSON)", group: "Import and export" },
  { key: "import.tracker", label: "Import the curriculum tracker JSON", group: "Import and export" },
  { key: "export.run", label: "Export Excel, CSV and JSON", group: "Import and export" },
  { key: "export.report", label: "Export the PDF report", group: "Import and export" },
  { key: "export.tracker", label: "Export the curriculum tracker JSON", group: "Import and export" },
  { key: "export.audit", label: "Export metadata and audit JSON", group: "Import and export" },
  { key: "nav.overview", label: "Overview", group: "Sidebar" },
  { key: "nav.questions", label: "Questions", group: "Sidebar" },
  { key: "nav.list", label: "List view", group: "Sidebar" },
  { key: "nav.sheet", label: "Sheet view", group: "Sidebar" },
  { key: "nav.board", label: "Board view", group: "Sidebar" },
  { key: "nav.calendar", label: "Calendar", group: "Sidebar" },
  { key: "nav.coverage", label: "Coverage", group: "Sidebar" },
  { key: "nav.team", label: "Team or My effort", group: "Sidebar" },
  { key: "nav.handovers", label: "Handovers", group: "Sidebar" },
  { key: "items.detail", label: "Open item pages (Page view); without it, work is done from the Home board", group: "Sidebar" },
  { key: "assign.bulk", label: "Assign work in bulk (Assign page)", group: "Editorial workflow" },
  { key: "checklists.manage", label: "Create and edit checklist templates", group: "Editorial workflow" },
  { key: "checklists.verify", label: "Verify checklist items done by others", group: "Editorial workflow" },
  { key: "reports.view", label: "View reports", group: "Insights" },
  { key: "team.view", label: "View team workload and capacity", group: "Insights" },
  { key: "corrections.approve", label: "Approve timer corrections", group: "Insights" },
  { key: "chat.manage", label: "Create chat groups and manage members", group: "Collaboration" },
  { key: "chat.channels", label: "Create channels (only channel admins post)", group: "Collaboration" },
  { key: "questions.ask", label: "Ask tracked questions", group: "Collaboration" },
  { key: "email.send", label: "Send email from the app", group: "Email" },
  { key: "email.manage", label: "Manage email settings, sender addresses and the full sent log", group: "Email" },
  { key: "dev.access", label: "Dev team section", group: "Departments" },
  { key: "studio.access", label: "Studio section (notes, exams, flash cards)", group: "Departments" },
  { key: "marketing.access", label: "Marketing section", group: "Departments" },
  { key: "sales.access", label: "Sales & Outreach section", group: "Departments" },
  { key: "salescalls.log", label: "Parent calls: see their own call list and log calls", group: "Parent calls" },
  { key: "salescalls.manage", label: "Parent calls: import lists, assign and rebalance agents, send unpicked contacts back", group: "Parent calls" },
  { key: "salescalls.dashboard", label: "Parent calls: the dashboard and analytics, every agent", group: "Parent calls" },
  { key: "salescalls.setup", label: "Parent calls: set up the call form (questions, lists, layouts, prices, script)", group: "Parent calls" },
  { key: "operations.access", label: "Operations section", group: "Departments" },
  { key: "people.operations", label: "People operations: manage the people of the departments Admin chose for Operations (roles, leads, chief officers; never Admin or owners)", group: "Departments" },
  { key: "tools.use", label: "Tools hub: notes, calendar, sheets, documents, decks and letters (Admin chooses which apps per role)", group: "Tools" },
  { key: "tools.letterhead", label: "Tools: change the official company letterhead", group: "Tools" },
  { key: "corr.create", label: "Correspondence: write official letters (drafts) and register incoming letters", group: "Correspondence" },
  { key: "corr.issue", label: "Correspondence: issue letters (gives the official number), dispatch them and void them", group: "Correspondence" },
  { key: "corr.view_all", label: "Correspondence: see every letter of the company (not only their own and their department's)", group: "Correspondence" },
  { key: "corr.directory", label: "Correspondence: add and edit companies and contacts in the directory", group: "Correspondence" },
  { key: "corr.admin", label: "Correspondence: set up entities, letter categories and numbering", group: "Correspondence" },
  { key: "corr.audit", label: "Correspondence: read the audit trail and number register (read only)", group: "Correspondence" },
  { key: "corr.template", label: "Correspondence: design letter templates and submit them for approval", group: "Correspondence" },
  { key: "corr.stamp", label: "Correspondence: apply official company stamps (the stamps they are allowed)", group: "Correspondence" },
  { key: "corr.workflow", label: "Correspondence: set up approval workflows and routing rules", group: "Correspondence" },
  { key: "owners.view", label: "Owners dashboard (stats and reports from every department, read only)", group: "Departments" },
  { key: "company.view", label: "Company overview: every department's dashboard, overall progress and money (read only)", group: "Departments" },
  { key: "chat.contact_owners", label: "Start direct chats with owners", group: "Collaboration" },
  { key: "hr.access", label: "HR section: employee records, org chart, documents and equipment", group: "HR" },
  { key: "hr.manage", label: "HR decisions: end employment, remove records, HR settings", group: "HR" },
  { key: "hr.sensitive", label: "See and edit salary grade, ID, tax and bank details", group: "HR" },
  { key: "hr.cases", label: "Confidential disciplinary and grievance cases", group: "HR" },
  { key: "attendance.manage", label: "Attendance for everyone: shifts, breaks and rules, badges and PINs, reviewing manual entries, flagged check-ins and corrections, reports", group: "HR" },
  { key: "attendance.capture", label: "Attendance capture setup: how people check in (QR posters, office networks, kiosks, phones)", group: "HR" },
  { key: "perf.library", label: "Performance: the KPI library, KRA templates, periods, corrections and calibration", group: "HR" },
  { key: "perf.view_company", label: "Performance: every department's and person's scorecard", group: "HR" },
  { key: "finance.access", label: "Finance section: record bills, invoices, payments, claims and purchases", group: "Finance" },
  { key: "finance.approve", label: "Approve payments, claims, purchases and payroll checks; close periods", group: "Finance" },
  { key: "finance.payroll", label: "Prepare payroll (salaries, allowances, deductions)", group: "Finance" },
  { key: "finance.view", label: "Read finance reports and dashboards", group: "Finance" },
  { key: "finance.owner_approve", label: "Give the final approval to payroll runs", group: "Finance" },
  { key: "support.lead", label: "Lead customer support: everything a support lead does (the Customer Support Head)", group: "Customer support" },
  { key: "support.conversations_all", label: "View every customer conversation (read only unless also an agent)", group: "Customer support" },
  { key: "support.assign", label: "Assign and transfer conversations to any agent", group: "Customer support" },
  { key: "support.delete_messages", label: "Delete any message in a customer conversation", group: "Customer support" },
  { key: "support.agents", label: "Manage agents: limits, skills and their status", group: "Customer support" },
  { key: "support.analytics", label: "Open the support analytics dashboard and monitor", group: "Customer support" },
  { key: "support.retention", label: "Manage retention: delete conversations and recordings, legal holds", group: "Customer support" },
  { key: "support.ivr", label: "Build, publish and switch on the phone menu (IVR)", group: "Customer support" },
  { key: "support.queues", label: "Change call queues, routing, skills, and see the live queue board", group: "Customer support" },
  { key: "support.content", label: "Draft and publish what the bot and Mini App say", group: "Customer support" },
  { key: "support.forwarding", label: "Set where agents may forward customer messages", group: "Customer support" },
  { key: "support.recordings", label: "Open every call record, listen to and download recordings", group: "Customer support" },
  { key: "support.export", label: "Export call records", group: "Customer support" },
  { key: "support.requests_setup", label: "Set support request destinations and approval chains", group: "Customer support" },
  { key: "cms.manage", label: "Noor: switch resources on, correct fields, start syncs", group: "Legacy CMS" },
  { key: "cms.sensitive", label: "Noor: see fields marked sensitive", group: "Legacy CMS" },
  { key: "cms.export", label: "Noor: export records", group: "Legacy CMS" },
  { key: "settings.manage", label: "Change workflow settings", group: "Administration" },
  { key: "curriculum.manage", label: "Fix and edit the curriculum and set auto-assign (team leads always can)", group: "Administration" },
  { key: "users.manage", label: "Manage users, roles, permissions and access", group: "Administration" },
  { key: "data.manage", label: "Empty, import and back up workspace data", group: "Administration" },
] as const;
export type Capability = (typeof CAPABILITIES)[number]["key"];

// Roles and permissions, "By role" grid: pick a role, then tick View, Edit, Delete and Update per area. Each box
// grants the capabilities listed for it (a box is half-ticked when the role has only some of them); an area without
// an action shows no box. Every capability belongs to one area, so the grid covers everything the other views do.
export const CRUD_ACTIONS = [
  { key: "v", short: "V", label: "View", hint: "See the pages and the data" },
  { key: "e", short: "E", label: "Edit", hint: "Create and add (new parts, bookings, entries)" },
  { key: "d", short: "D", label: "Delete", hint: "Remove, cancel or archive" },
  { key: "u", short: "U", label: "Update", hint: "Change what exists: status, assignment, approval, settings" },
] as const;
export type CrudKey = (typeof CRUD_ACTIONS)[number]["key"];
export type CrudArea = { key: string; label: string; group: string; caps: Partial<Record<CrudKey, Capability[]>> };
export const CRUD_AREAS: CrudArea[] = [
  { key: "production", label: "Production parts", group: "Production", caps: { v: ["nav.overview", "nav.list", "nav.sheet", "nav.board", "nav.calendar", "nav.coverage", "items.detail"], e: ["items.create"], d: ["items.close"], u: ["items.plan", "work.override"] } },
  { key: "handovers", label: "Handovers", group: "Production", caps: { v: ["nav.handovers"], u: ["assign.bulk"] } },
  { key: "release", label: "Emergency release", group: "Production", caps: { u: ["release.emergency"] } },
  { key: "team-overview", label: "Team overview (recorded, in progress, redo)", group: "Production", caps: { v: ["team.overview"] } },
  { key: "sessions", label: "Studio sessions", group: "Production", caps: { v: ["sessions.view"], e: ["sessions.book"], d: ["sessions.cancel"], u: ["sessions.update"] } },
  { key: "presenters", label: "Teachers", group: "Production", caps: { v: ["presenters.view"], e: ["presenters.register"], d: ["presenters.remove"], u: ["presenters.assign"] } },
  { key: "checklists", label: "Checklists", group: "Production", caps: { e: ["checklists.manage"], u: ["checklists.verify"] } },
  { key: "questions", label: "Questions", group: "Collaboration", caps: { v: ["nav.questions"], e: ["questions.ask"] } },
  { key: "chat", label: "Chat groups and channels", group: "Collaboration", caps: { v: ["chat.contact_owners"], e: ["chat.channels"], u: ["chat.manage"] } },
  { key: "email", label: "Email", group: "Collaboration", caps: { e: ["email.send"], u: ["email.manage"] } },
  { key: "team", label: "Team, effort and timer corrections", group: "Insights", caps: { v: ["nav.team", "team.view"], u: ["corrections.approve"] } },
  { key: "reports", label: "Reports", group: "Insights", caps: { v: ["reports.view"] } },
  { key: "export", label: "Export (Excel, CSV, JSON, PDF, tracker, audit)", group: "Import and export", caps: { v: ["export.run", "export.report", "export.tracker", "export.audit"] } },
  { key: "import-progress", label: "Import progress (work done, recording schedule)", group: "Import and export", caps: { e: ["import.stage"] } },
  { key: "import", label: "Import planning, curriculum and the tracker", group: "Import and export", caps: { e: ["import.run", "import.tracker"] } },
  { key: "company", label: "Company overview and owners' dashboard", group: "Departments", caps: { v: ["company.view", "owners.view"] } },
  { key: "dev", label: "Dev team section", group: "Departments", caps: { v: ["dev.access"] } },
  { key: "studio", label: "Studio section (notes, exams, flash cards)", group: "Departments", caps: { v: ["studio.access"] } },
  { key: "marketing", label: "Marketing section", group: "Departments", caps: { v: ["marketing.access"] } },
  { key: "sales", label: "Sales & Outreach section", group: "Departments", caps: { v: ["sales.access"] } },
  { key: "sales-calls", label: "Parent calls", group: "Departments", caps: { v: ["salescalls.dashboard"], e: ["salescalls.log"], u: ["salescalls.manage", "salescalls.setup"] } },
  { key: "operations", label: "Operations section", group: "Departments", caps: { v: ["operations.access"], u: ["people.operations"] } },
  { key: "tools", label: "Tools hub (notes, calendar, sheets, documents, decks, letters)", group: "Tools", caps: { v: ["tools.use"], u: ["tools.letterhead"] } },
  { key: "corr-letters", label: "Official letters", group: "Correspondence", caps: { v: ["corr.view_all"], e: ["corr.create"], u: ["corr.issue"] } },
  { key: "corr-setup", label: "Directory, categories, numbering and audit", group: "Correspondence", caps: { v: ["corr.audit"], e: ["corr.directory"], u: ["corr.admin"] } },
  { key: "corr-design", label: "Templates, stamps and workflows", group: "Correspondence", caps: { e: ["corr.template"], u: ["corr.stamp", "corr.workflow"] } },
  { key: "hr", label: "HR records", group: "HR", caps: { v: ["hr.access"], d: ["hr.manage"], u: ["hr.sensitive"] } },
  { key: "hr-cases", label: "HR cases", group: "HR", caps: { v: ["hr.cases"] } },
  { key: "attendance", label: "Attendance", group: "HR", caps: { u: ["attendance.manage", "attendance.capture"] } },
  { key: "performance", label: "Performance", group: "HR", caps: { v: ["perf.view_company"], u: ["perf.library"] } },
  { key: "finance", label: "Finance", group: "Finance", caps: { v: ["finance.view"], e: ["finance.access", "finance.payroll"], u: ["finance.approve", "finance.owner_approve"] } },
  { key: "support-conversations", label: "Customer conversations", group: "Customer support", caps: { v: ["support.conversations_all"], d: ["support.delete_messages"], u: ["support.assign", "support.lead"] } },
  { key: "support-calls", label: "Calls and recordings", group: "Customer support", caps: { v: ["support.recordings", "support.export", "support.analytics"], d: ["support.retention"], u: ["support.queues", "support.ivr"] } },
  { key: "support-setup", label: "Support setup (agents, content, forwarding, requests)", group: "Customer support", caps: { e: ["support.content"], u: ["support.agents", "support.forwarding", "support.requests_setup"] } },
  { key: "cms", label: "Noor (legacy CMS)", group: "Legacy CMS", caps: { v: ["cms.sensitive", "cms.export"], u: ["cms.manage"] } },
  { key: "admin-users", label: "People, roles and permissions", group: "Administration", caps: { u: ["users.manage"] } },
  { key: "admin-data", label: "Workspace data (empty, import, back up)", group: "Administration", caps: { d: ["data.manage"] } },
  { key: "admin-settings", label: "Workflow settings", group: "Administration", caps: { u: ["settings.manage"] } },
  { key: "curriculum", label: "Curriculum (fix, edit, auto-assign)", group: "Production", caps: { u: ["curriculum.manage"] } },
];

// Sidebar pages everyone sees unless Admin turns them off for a role.
export const NAV_CAPABILITIES: Capability[] = ["nav.overview", "nav.questions", "nav.list", "nav.sheet", "nav.board", "nav.calendar", "nav.coverage", "nav.team", "nav.handovers"];
// Editorial workflow tools; team leads get them for their own stage, Admin for every stage.
export const EDITORIAL_CAPABILITIES: Capability[] = ["assign.bulk", "checklists.manage", "checklists.verify"];
// Team members see their own work only: their Home board, questions and their own effort. Team leads see the whole
// workflow (Overview, lists, board, coverage, reports) on top of their role.
const STAFF: Capability[] = ["nav.questions", "nav.team"];
const FULL_VIEW: Capability[] = [...NAV_CAPABILITIES, "items.detail"];

export const DEFAULT_PERMISSIONS: Record<Role, Capability[]> = {
  // Recording members also see their team's overview (what is recorded, in progress, sent back to redo).
  recording: [...STAFF, "team.overview"],
  editing: STAFF,
  uploading: STAFF,
  // Publication reviews and releases from the item page, with the release calendar.
  publication: [...STAFF, "nav.calendar", "items.detail"],
  // Managers follow delivery: they view everything but do not edit item data.
  manager: [...FULL_VIEW, "team.overview", "sessions.view", "presenters.view", "export.run", "export.report", "export.tracker", "export.audit", "reports.view", "team.view", "corrections.approve", "chat.manage", "chat.channels", "chat.contact_owners", "email.send", "questions.ask", "settings.manage", "curriculum.manage", "company.view"],
  // Assistant managers follow production read only (no planning, editing or status changes); they run studio
  // sessions and presenters: book, change and cancel sessions, register presenters and assign them. No imports
  // unless Admin allows them (Roles and permissions, Import progress).
  assistant_manager: [...FULL_VIEW, "team.overview", "reports.view", "team.view", "export.run", "export.report", "questions.ask", "chat.channels", "chat.contact_owners", "email.send", "sessions.view", "sessions.book", "sessions.update", "sessions.cancel", "presenters.view", "presenters.register", "presenters.assign", "presenters.remove"],
  // Department roles see their own section only; Admin can widen this in Roles and permissions.
  owner: ["perf.view_company", "owners.view", "company.view", "finance.view", "finance.owner_approve", "items.detail", "nav.overview", "nav.coverage", "reports.view", "team.view", "export.run", "export.report", "chat.channels", "chat.contact_owners", "email.send"],
  developer: ["dev.access"],
  content: ["studio.access"],
  marketing: ["marketing.access", "email.send"],
  hr_manager: ["perf.library", "perf.view_company", "hr.access", "hr.manage", "hr.sensitive", "hr.cases", "attendance.manage", "finance.payroll", "nav.questions", "email.send", "chat.channels"],
  hr_officer: ["hr.access", "attendance.manage", "nav.questions", "email.send"],
  finance_manager: ["finance.access", "finance.approve", "finance.payroll", "finance.view", "nav.questions", "email.send", "chat.channels", "company.view"],
  accountant: ["finance.access", "finance.view", "nav.questions", "email.send"],
  support: ["nav.questions", "chat.channels", "email.send"],
  // Sales and Operations have their own sections (they once borrowed the owners' company view, which hid them).
  sales: ["sales.access", "salescalls.log", "marketing.access", "nav.questions", "email.send", "chat.channels", "tools.use"],
  operations: ["operations.access", "salescalls.manage", "hr.access", "nav.questions", "chat.channels", "email.send", "tools.use"],
  ceo: ["company.view", "owners.view", "perf.view_company", "finance.view", "reports.view", "team.view", "nav.overview", "nav.coverage", "items.detail", "export.run", "export.report", "chat.channels", "chat.contact_owners", "email.send", "tools.use"],
  cfo: ["company.view", "finance.view", "finance.approve", "finance.owner_approve", "reports.view", "export.run", "export.report", "chat.channels", "chat.contact_owners", "email.send", "tools.use"],
  cto: ["company.view", "dev.access", "reports.view", "team.view", "export.run", "export.report", "chat.channels", "chat.contact_owners", "email.send", "tools.use"],
  cedo: ["company.view", "studio.access", "perf.view_company", "nav.overview", "nav.coverage", "items.detail", "reports.view", "team.view", "curriculum.manage", "export.run", "export.report", "chat.channels", "chat.contact_owners", "email.send", "tools.use"],
  coo: ["company.view", "owners.view", "operations.access", "salescalls.dashboard", "perf.view_company", "nav.overview", "nav.coverage", "items.detail", "reports.view", "team.view", "export.run", "export.report", "chat.channels", "chat.contact_owners", "email.send", "tools.use"],
  admin: [
    ...FULL_VIEW,
    "items.create",
    "items.plan",
    "items.close",
    "users.manage",
    "data.manage",
    "settings.manage",
    "curriculum.manage",
    "chat.manage",
    "import.run",
    "import.stage",
    "import.tracker",
    "export.run",
    "export.report",
    "export.tracker",
    "export.audit",
    "reports.view",
    "team.view",
    "chat.channels",
    "chat.contact_owners",
    "email.send",
    "email.manage",
    "dev.access",
    "studio.access",
    "marketing.access",
    "sales.access",
    "salescalls.log",
    "salescalls.manage",
    "salescalls.dashboard",
    "salescalls.setup",
    "operations.access",
    "people.operations",
    "tools.use",
    "tools.letterhead",
    "owners.view",
    "company.view",
    "hr.access",
    "hr.manage",
    "attendance.manage",
    "attendance.capture",
    "perf.library",
    "perf.view_company",
    "support.lead",
    "support.conversations_all",
    "support.assign",
    "support.delete_messages",
    "support.agents",
    "support.analytics",
    "support.retention",
    "support.ivr",
    "support.queues",
    "support.content",
    "support.forwarding",
    "support.recordings",
    "support.export",
    "support.requests_setup",
    "cms.manage",
    "cms.sensitive",
    "cms.export",
    "team.overview",
    "sessions.view",
    "sessions.book",
    "sessions.update",
    "sessions.cancel",
    "presenters.view",
    "presenters.register",
    "presenters.assign",
    "presenters.remove",
    ...EDITORIAL_CAPABILITIES,
  ],
};

// The COO also has every right of the Operations role (the operations team lead's) and the Owner role, all of
// Parent calls but logging calls (the COO is not a sales agent), and correspondence as both have it: writing letters
// and the directory (Operations) and every letter and the audit (Owner).
DEFAULT_PERMISSIONS.coo = [
  ...new Set<Capability>([
    ...DEFAULT_PERMISSIONS.coo,
    ...DEFAULT_PERMISSIONS.operations,
    ...DEFAULT_PERMISSIONS.owner,
    "salescalls.manage",
    "salescalls.setup",
    "corr.create",
    "corr.directory",
    "corr.view_all",
    "corr.audit",
  ]),
];

// Everyone gets the Tools hub by default (Admin narrows it per app and role in Admin, Tools hub). New arrays, so
// the lists that several roles share are not changed.
for (const r of Object.keys(DEFAULT_PERMISSIONS) as Role[]) if (!DEFAULT_PERMISSIONS[r].includes("tools.use")) DEFAULT_PERMISSIONS[r] = [...DEFAULT_PERMISSIONS[r], "tools.use"];

// Departments group people by role. Heads and leads (Admin, Departments) see and assign the whole department's
// work; members see their own. Production keeps its stage team leads.
export const DEPARTMENTS = ["production", "dev", "studio", "marketing", "support", "sales", "operations"] as const;
export type Department = (typeof DEPARTMENTS)[number];
export const DEPARTMENT_LABELS: Record<Department, string> = {
  production: "Production",
  dev: "Dev team",
  studio: "Studio",
  marketing: "Marketing",
  support: "Customer Support",
  sales: "Sales & Outreach",
  operations: "Operations",
};
export const DEPARTMENT_ROLES: Record<Department, Role[]> = {
  production: ["recording", "editing", "uploading", "publication", "manager", "assistant_manager"],
  dev: ["developer"],
  studio: ["content"],
  marketing: ["marketing"],
  support: ["support"],
  sales: ["sales"],
  operations: ["operations"],
};
export const POSITIONS = ["head", "lead", "member"] as const;
export type Position = (typeof POSITIONS)[number];
export const POSITION_LABELS: Record<Position, string> = { head: "Head", lead: "Lead", member: "Member" };

// Team leads (Admin, Teams) get these on top of their roles; Admin can change them per team.
export type LeadKey = `lead.${Stage}`;
export const leadKey = (stage: Stage): LeadKey => `lead.${stage}`;
const LEAD_BASE: Capability[] = [...NAV_CAPABILITIES, "items.detail", "reports.view", "team.view", "questions.ask", "export.run", "export.report", "export.tracker", "import.stage", "chat.channels", ...EDITORIAL_CAPABILITIES];
export const DEFAULT_LEAD_PERMISSIONS: Record<LeadKey, Capability[]> = {
  "lead.recording": [...LEAD_BASE, "items.create", "items.plan", "import.tracker"],
  "lead.editing": LEAD_BASE,
  "lead.uploading": LEAD_BASE,
  "lead.publication": LEAD_BASE,
};

export type PermissionMatrix = Record<Role | LeadKey | string, Capability[]>;

export function isStageRole(role: Role): role is Stage {
  return role === "recording" || role === "editing" || role === "uploading" || role === "publication";
}

export const STAGES = ["recording", "editing", "uploading", "publication"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  recording: "Recording",
  editing: "Editing",
  uploading: "Uploading",
  publication: "Publication",
};

export const NEXT_STAGE: Record<Stage, Stage | null> = {
  recording: "editing",
  editing: "uploading",
  uploading: "publication",
  publication: null,
};

export const PREV_STAGE: Record<Stage, Stage | null> = {
  recording: null,
  editing: "recording",
  uploading: "editing",
  publication: "uploading",
};

export function stageIndex(stage: Stage) {
  return STAGES.indexOf(stage);
}

// Common stage-attempt states. "returned" and "superseded" are closed attempt outcomes.
export const ATTEMPT_STATUSES = [
  "queued",
  "in_progress",
  "paused",
  "blocked",
  "finished",
  "lead_review",
  "ready",
  "awaiting_handoff",
  "completed",
  "returned",
  "superseded",
] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

// One vocabulary everywhere. A team member works To do, In progress, then Done (not sent yet); sending it puts it
// With the team lead, who approves it (Ready for handover) and hands it over to the next team's lead (Handed over).
export const STATUS_LABELS: Record<AttemptStatus, string> = {
  queued: "To do",
  in_progress: "In progress",
  paused: "Paused",
  blocked: "Blocked",
  finished: "Done, not sent",
  lead_review: "With team lead",
  ready: "Ready for handover",
  awaiting_handoff: "Handed over",
  completed: "Done",
  returned: "Returned",
  superseded: "Replaced",
};

export const OPEN_STATUSES: AttemptStatus[] = ["queued", "in_progress", "paused", "blocked", "finished", "lead_review", "ready", "awaiting_handoff"];
// Still with the team member (not yet sent to the team lead).
export const WORKER_STATUSES: AttemptStatus[] = ["queued", "in_progress", "paused", "blocked", "finished"];

// Substates shown inside Uploading and Publication.
export const UPLOAD_SUBSTATES = ["uploading", "processing", "failed", "uploaded"] as const;
export const PUBLICATION_SUBSTATES = ["pending_review", "changes_requested", "ready", "scheduled", "failed"] as const;
export type Substate = (typeof UPLOAD_SUBSTATES)[number] | (typeof PUBLICATION_SUBSTATES)[number];

export const SUBSTATE_LABELS: Record<string, string> = {
  uploading: "Uploading",
  processing: "Processing",
  failed: "Failed",
  uploaded: "Uploaded",
  pending_review: "In review",
  changes_requested: "Changes requested",
  ready: "Approved",
  scheduled: "Scheduled",
};

export const LIFECYCLES = ["draft", "in_production", "published", "archived", "cancelled"] as const;
export type Lifecycle = (typeof LIFECYCLES)[number];

export const LIFECYCLE_LABELS: Record<Lifecycle, string> = {
  draft: "Draft",
  in_production: "In production",
  published: "Published",
  archived: "Archived",
  cancelled: "Cancelled",
};

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const COMPLEXITIES = ["simple", "standard", "complex"] as const;
export type Complexity = (typeof COMPLEXITIES)[number];
export const COMPLEXITY_LABELS: Record<Complexity, string> = {
  simple: "Simple",
  standard: "Standard",
  complex: "Complex",
};

export const ASSET_KINDS = [
  "raw",
  "master",
  "captions",
  "thumbnail",
  "transcript",
  "document",
  "take_notes",
] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];
export const ASSET_KIND_LABELS: Record<AssetKind, string> = {
  raw: "Raw footage",
  master: "Edited master",
  captions: "Captions",
  thumbnail: "Thumbnail",
  transcript: "Transcript",
  document: "Supporting document",
  take_notes: "Take notes",
};

export const PROVENANCES = ["live", "imported", "historical"] as const;
export type Provenance = (typeof PROVENANCES)[number];

// Sheet view: stage-specific labels mapped onto the common workflow states.
export type SheetStatusOption = { value: string; label: string };

const COMMON_OPTIONS: SheetStatusOption[] = [
  { value: "queued", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "paused", label: "Paused" },
  { value: "blocked", label: "Blocked" },
  { value: "ready_for_handover", label: "Ready for handover" },
  { value: "awaiting_handoff", label: "Handed over" },
  { value: "completed", label: "Done" },
];

export const SHEET_STATUS_OPTIONS: Record<Stage, SheetStatusOption[]> = {
  recording: COMMON_OPTIONS,
  editing: COMMON_OPTIONS,
  uploading: [
    { value: "queued", label: "To do" },
    { value: "sub:uploading", label: "Uploading" },
    { value: "sub:processing", label: "Processing" },
    { value: "sub:failed", label: "Upload failed" },
    { value: "blocked", label: "Blocked" },
    { value: "ready_for_handover", label: "Ready for handover" },
    { value: "awaiting_handoff", label: "Handed over" },
    { value: "completed", label: "Done" },
  ],
  publication: [
    { value: "queued", label: "In review" },
    { value: "sub:changes_requested", label: "Changes requested" },
    { value: "sub:ready", label: "Approved" },
    { value: "sub:scheduled", label: "Scheduled" },
    { value: "completed", label: "Published" },
    { value: "sub:failed", label: "Release failed" },
  ],
};

// Simplified per-stage status used by coverage and overview reports.
export type SimpleStatus = "done" | "in_process" | "missing" | "none";
export const SIMPLE_STATUS_LABELS: Record<SimpleStatus, string> = { done: "Done", in_process: "In process", missing: "Missing", none: "-" };

export function sheetStatusValue(stage: Stage, status: AttemptStatus | null, substate: string | null): string | null {
  if (!status) return null;
  if (stage === "uploading") {
    if (status === "in_progress" || status === "paused") return substate === "processing" ? "sub:processing" : "sub:uploading";
    if (substate === "failed" && status !== "completed" && status !== "awaiting_handoff") return "sub:failed";
  }
  if (stage === "publication") {
    if (status === "completed") return "completed";
    if (substate && ["changes_requested", "ready", "scheduled", "failed"].includes(substate)) return `sub:${substate}`;
    return "queued";
  }
  return status;
}

// Work sent back to a team (returned for rework, or a redo request) reads Redo, not In progress, while the team
// member has it. Restoring an archived part also reopens a stage, but that is not a redo.
export const isRedo = (cause?: string | null, note?: string | null, leadReturned?: number | boolean | null) => !!Number(leadReturned ?? 0) || ((cause === "returned" || cause === "reopened") && !(note ?? "").startsWith("Restored:"));
const REDO_LABELS_BY_STATUS: Partial<Record<AttemptStatus, string>> = { queued: "Redo, to do", in_progress: "Redo", paused: "Redo, paused" };
export const showsRedo = (stage: Stage | null, status: AttemptStatus | null, redo?: boolean | null) => !!redo && !!status && stage !== "publication" && !!REDO_LABELS_BY_STATUS[status];

export function sheetStatusLabel(stage: Stage, status: AttemptStatus | null, substate: string | null, redo?: boolean | null): string {
  if (showsRedo(stage, status, redo)) return stage === "uploading" && status === "in_progress" && substate === "processing" ? "Redo, processing" : REDO_LABELS_BY_STATUS[status!]!;
  const v = sheetStatusValue(stage, status, substate);
  if (!v) return "Not started";
  return SHEET_STATUS_OPTIONS[stage].find((o) => o.value === v)?.label ?? STATUS_LABELS[status as AttemptStatus] ?? v;
}

// What a redo request asks of each stage (sent as a request card to that team's chat).
export const REDO_LABELS: Record<Stage, string> = {
  recording: "Retake recording",
  editing: "Re-edit",
  uploading: "Re-upload",
  publication: "Re-publish",
};

export const RETURN_REASONS = [
  "audio_quality",
  "video_quality",
  "content_error",
  "missing_asset",
  "caption_issue",
  "metadata_issue",
  "curriculum_mismatch",
  "other",
] as const;
export const RETURN_REASON_LABELS: Record<string, string> = {
  audio_quality: "Audio quality",
  video_quality: "Video quality",
  content_error: "Content or accuracy error",
  missing_asset: "Missing or wrong asset",
  caption_issue: "Captions issue",
  metadata_issue: "Metadata issue",
  curriculum_mismatch: "Curriculum mismatch",
  other: "Other",
};

export const BLOCKER_CAUSES = [
  "presenter_unavailable",
  "equipment",
  "waiting_raw_footage",
  "waiting_replacement_audio",
  "waiting_approval",
  "platform_issue",
  "connectivity",
  "content_clarification",
  "other",
] as const;
export const BLOCKER_CAUSE_LABELS: Record<string, string> = {
  presenter_unavailable: "Presenter unavailable",
  equipment: "Equipment or studio",
  waiting_raw_footage: "Waiting for raw footage",
  waiting_replacement_audio: "Waiting for replacement audio",
  waiting_approval: "Waiting for approval",
  platform_issue: "Platform or processing issue",
  connectivity: "Connectivity or transfer",
  content_clarification: "Content clarification needed",
  other: "Other",
};

export const DISCUSSION_BOARDS = ["general", "recording", "editing", "uploading", "publication", "curriculum"] as const;
export const DISCUSSION_BOARD_LABELS: Record<string, string> = {
  general: "General",
  recording: "Recording",
  editing: "Editing",
  uploading: "Uploading",
  publication: "Publication",
  curriculum: "Curriculum",
};
export const DISCUSSION_CATEGORIES = ["question", "decision", "blocker", "announcement", "improvement"] as const;
export const DISCUSSION_CATEGORY_LABELS: Record<string, string> = {
  question: "Question",
  decision: "Decision",
  blocker: "Blocker",
  announcement: "Announcement",
  improvement: "Improvement",
};

export const NOTIFICATION_TYPES = [
  "assignment",
  "handoff",
  "approval",
  "mention",
  "question",
  "deadline",
  "overdue",
  "blocker",
  "failure",
  "published",
  "job",
  "discussion",
  "hr",
  "security",
  "mail",
  "assistant",
  "role",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  assignment: "Assignments",
  handoff: "Handoffs",
  approval: "Approvals",
  mention: "Mentions",
  question: "Manager questions",
  deadline: "Nearing deadline",
  overdue: "Overdue work",
  blocker: "Unresolved blockers",
  failure: "Failed uploads and releases",
  published: "Successful publication",
  job: "Import and export jobs",
  discussion: "Chat groups",
  hr: "HR reminders (documents, contracts, probation)",
  security: "Account security (new sign-ins, lockouts)",
  mail: "New email in your mailbox",
  assistant: "Routines to approve and their answers",
  role: "Role changes (finish your work first, continue where you stopped)",
};
// Essential workflow notifications stay visible even when the type is muted.
export const ESSENTIAL_NOTIFICATION_TYPES: NotificationType[] = ["assignment", "handoff", "approval", "question", "security", "role"];

export function roleForStage(stage: Stage): Role {
  return stage;
}
