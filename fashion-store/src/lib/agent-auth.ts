import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

/** A new API key: shown once to the owner, only its hash is stored. */
export function newAgentToken() {
  const token = `vella_${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashAgentToken(token) };
}

export function hashAgentToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Checks `Authorization: Bearer <key>` for /api/agent/*. Returns an error Response to send back, or null when allowed.
 * The lookup is by SHA-256 of the key (no plaintext stored, no timing leak on the key itself).
 */
export async function agentGuard(req: Request): Promise<Response | null> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token.startsWith("vella_")) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const row = await prisma.agentToken.findUnique({ where: { hash: hashAgentToken(token) }, select: { id: true, lastUsedAt: true } });
  if (!row) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await rateLimit(`agent:${row.id}`, 600, 600))) return Response.json({ error: "Too many requests" }, { status: 429 });
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await prisma.agentToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  }
  return null;
}

/** JSON error for anything thrown inside an agent route. */
export function agentError(e: unknown) {
  if (e && typeof e === "object" && "issues" in e) return Response.json({ error: "Invalid input", issues: (e as { issues: unknown }).issues }, { status: 400 });
  return Response.json({ error: e instanceof Error ? e.message : "Error" }, { status: 400 });
}
