import { z } from "zod";
import { prisma } from "@/lib/db";
import { agentError, agentGuard } from "@/lib/agent-auth";
import { listSupplierSources } from "@/lib/supplier-sync";

export const dynamic = "force-dynamic";

/** Supplier sources with their last sync. */
export async function GET(req: Request) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  const sources = await listSupplierSources();
  return Response.json({ suppliers: sources.map((s) => ({ id: s.id ?? null, name: s.name, url: s.url, lastSyncAt: s.lastSyncAt ?? null, lastResult: s.lastResult ?? null })) });
}

/** Adds a supplier: { name, url } (Ager .xls price list or an XML/YML feed). Syncing it is a separate POST /api/agent/sync. */
export async function POST(req: Request) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  try {
    const d = z
      .object({ name: z.string().trim().min(1).max(60), url: z.string().trim().url().refine((u) => /^https?:\/\//i.test(u)) })
      .parse(await req.json().catch(() => ({})));
    const s = await prisma.supplierSource.upsert({ where: { url: d.url }, update: { name: d.name }, create: d });
    return Response.json({ supplier: s });
  } catch (e) {
    return agentError(e);
  }
}
