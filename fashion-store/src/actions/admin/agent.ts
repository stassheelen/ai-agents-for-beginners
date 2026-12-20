"use server";

import { prisma } from "@/lib/db";
import { actionError, requireAdmin, type ActionResult } from "@/lib/admin";
import { newAgentToken } from "@/lib/agent-auth";

/** Issues a new API key for /api/agent/* and revokes the old one. The key is returned once and never stored. */
export async function createAgentToken(): Promise<ActionResult<{ token: string }>> {
  try {
    await requireAdmin();
    const { token, hash } = newAgentToken();
    await prisma.$transaction([prisma.agentToken.deleteMany({}), prisma.agentToken.create({ data: { hash } })]);
    return { ok: true, data: { token }, message: "Новий ключ створено, старий більше не діє" };
  } catch (e) {
    return actionError(e);
  }
}

/** Turns API access off. */
export async function revokeAgentTokens(): Promise<ActionResult> {
  try {
    await requireAdmin();
    await prisma.agentToken.deleteMany({});
    return { ok: true, message: "Доступ через API вимкнено" };
  } catch (e) {
    return actionError(e);
  }
}
