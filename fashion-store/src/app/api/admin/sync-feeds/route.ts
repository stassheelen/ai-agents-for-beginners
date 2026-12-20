import { assertSameOrigin, requireAdmin, UnauthorizedError } from "@/lib/admin";
import { rateLimit } from "@/lib/rate-limit";
import { supplierFeedUrls, syncSupplierFeeds } from "@/lib/supplier-sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Shorter than the cron's budget so one click answers within a few minutes; the button repeats until done. */
const TIME_BUDGET_MS = 200_000;

/** Admin "update from supplier now": the same sync as the nightly cron, one time-boxed pass per request. */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin();
    await assertSameOrigin(req);
    if (!supplierFeedUrls().length) return Response.json({ error: "Не задано джерело постачальника (FEED_URLS)" }, { status: 400 });
    if (!(await rateLimit(`sync-feeds:${admin.id}`, 60, 600))) return Response.json({ error: "Забагато запусків, зачекайте кілька хвилин" }, { status: 429 });
    return Response.json({ feeds: await syncSupplierFeeds(TIME_BUDGET_MS) });
  } catch (e) {
    if (e instanceof UnauthorizedError) return Response.json({ error: "Немає доступу" }, { status: 401 });
    return Response.json({ error: e instanceof Error ? e.message : "Помилка оновлення" }, { status: 400 });
  }
}
