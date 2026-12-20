import { assertSameOrigin, requireAdmin, UnauthorizedError } from "@/lib/admin";
import { rateLimit } from "@/lib/rate-limit";
import { listSupplierSources, syncSupplierFeeds } from "@/lib/supplier-sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Shorter than the cron's budget so one click answers within a few minutes; the button repeats until done. */
const TIME_BUDGET_MS = 200_000;

/**
 * Admin "Оновити з …": the same sync as the nightly cron, one time-boxed pass per request.
 * Body `{ url }` picks one supplier (only a source from the list); without it, all of them.
 */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    await assertSameOrigin(req);
    const body = (await req.json().catch(() => ({}))) as { url?: unknown };
    const all = await listSupplierSources();
    const sources = typeof body.url === "string" ? all.filter((s) => s.url === body.url) : all;
    if (!sources.length) return Response.json({ error: "Постачальника не знайдено — додайте його в розділі «Постачальники»" }, { status: 400 });
    if (!(await rateLimit(`sync-feeds:${admin.id}`, 60, 600))) return Response.json({ error: "Забагато запусків, зачекайте кілька хвилин" }, { status: 429 });
    return Response.json({ feeds: await syncSupplierFeeds(TIME_BUDGET_MS, sources) });
  } catch (e) {
    if (e instanceof UnauthorizedError) return Response.json({ error: "Немає доступу" }, { status: 401 });
    return Response.json({ error: e instanceof Error ? e.message : "Помилка оновлення" }, { status: 400 });
  }
}
