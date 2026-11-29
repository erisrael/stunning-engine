"use server";

import { requireViewer } from "@/server/auth";
import { wrap } from "@/server/action-result";
import { can } from "@/server/users";
import { audit, WorkflowError } from "@/server/workflow";
import { saveAccessGrants, type Grant } from "@/server/access-groups";

export async function saveAccessGrantsAction(grants: Grant[]) {
  return wrap(async () => {
    const user = await requireViewer();
    if (!can(user, "users.manage") || user.previewBy) throw new WorkflowError("FORBIDDEN", "Only Admin gives rights to groups.");
    const saved = await saveAccessGrants(user.id, grants);
    await audit({ actor: user }, { action: "access.groups", summary: `${user.name} changed the rights given by group (${saved.length} groups)`, newValue: saved });
    return saved;
  });
}
