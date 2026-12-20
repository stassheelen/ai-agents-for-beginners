import { agentError, agentGuard } from "@/lib/agent-auth";
import { listSupplierSources, syncSupplierFeeds } from "@/lib/supplier-sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const TIME_BUDGET_MS = 200_000;

/**
 * Runs the supplier sync now, one time-boxed pass: body { url? } for one supplier, otherwise all.
 * Repeat while any feed reports complete: false (new models are imported in portions).
 */
export async function POST(req: Request) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  try {
    const body = (await req.json().catch(() => ({}))) as { url?: unknown };
    const all = await listSupplierSources();
    const sources = typeof body.url === "string" ? all.filter((s) => s.url === body.url) : all;
    if (!sources.length) return Response.json({ error: "No such supplier" }, { status: 404 });
    return Response.json({ feeds: await syncSupplierFeeds(TIME_BUDGET_MS, sources) });
  } catch (e) {
    return agentError(e);
  }
}
