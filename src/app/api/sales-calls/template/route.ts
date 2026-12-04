import { getViewer } from "@/server/auth";
import { canManageCalls, importTemplate } from "@/server/sales-calls";
import { LIST_KINDS, type ListKind } from "@/lib/sales-calls";

// The import template for Operations: a parent, student or mixed list (Excel, with the choices as dropdowns).
export async function GET(request: Request) {
  const viewer = await getViewer();
  if (!viewer) return new Response("Sign in required", { status: 401 });
  if (!canManageCalls(viewer)) return new Response("Not allowed", { status: 403 });
  const k = new URL(request.url).searchParams.get("kind");
  const kind: ListKind = (LIST_KINDS as readonly string[]).includes(k ?? "") ? (k as ListKind) : "mixed";
  const buf = await importTemplate(kind);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="parent-calls-${kind}-template.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
