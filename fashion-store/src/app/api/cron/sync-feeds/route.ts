import { commitImport, parseFeedText } from "@/lib/importer";
import { fetchFeed } from "@/lib/yml-feed";
import { prisma } from "@/lib/db";
import { invalidateStore } from "@/lib/cache";
import { sendTelegram, tgEscape } from "@/lib/telegram";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Stop starting new chunks after this, so the function finishes inside maxDuration. */
const TIME_BUDGET_MS = 240_000;

type FeedReport = { url: string; created: number; updated: number; errors: number; outOfStock: number; complete: boolean; error?: string };

/**
 * Daily supplier sync (Vercel Cron, see vercel.json): re-imports every feed in FEED_URLS, so prices, stock,
 * photos and new products follow the supplier, then sets stock 0 on that supplier's variants that are no
 * longer in its feed (nothing is deleted). A summary goes to the owner's Telegram.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });

  const urls = (process.env.FEED_URLS ?? "").split(/[\s,]+/).filter(Boolean);
  const started = Date.now();
  const feeds: FeedReport[] = [];

  for (const url of urls) {
    const report: FeedReport = { url, created: 0, updated: 0, errors: 0, outOfStock: 0, complete: false };
    feeds.push(report);
    try {
      const { rows } = parseFeedText(await fetchFeed(url));
      const host = new URL(url).hostname.replace(/^www\./, "");
      for (const r of rows) r.data.supplier ??= host;

      for (let chunk = 0; ; chunk++) {
        const res = await commitImport(rows, { chunk });
        report.created += res.created;
        report.updated += res.updated;
        report.errors += res.errors;
        if (res.done) {
          report.complete = true;
          break;
        }
        if (Date.now() - started > TIME_BUDGET_MS) break;
      }

      // Only after a full pass: anything of this supplier missing from the feed is sold out there.
      if (report.complete) {
        const supplier = rows[0]?.data.supplier;
        const skus = rows.map((r) => r.data.sku).filter((s): s is string => Boolean(s));
        if (supplier && skus.length) {
          const { count } = await prisma.productVariant.updateMany({
            where: { product: { supplier }, sku: { notIn: skus }, stock: { gt: 0 } },
            data: { stock: 0 },
          });
          report.outOfStock = count;
        }
      }
    } catch (e) {
      report.error = e instanceof Error ? e.message : "Помилка";
    }
  }

  invalidateStore();
  if (feeds.length) {
    const lines = feeds.map((f) =>
      f.error
        ? `❌ ${tgEscape(f.url)}\n${tgEscape(f.error)}`
        : `${f.complete ? "✅" : "⏳"} ${tgEscape(new URL(f.url).hostname)}: нових ${f.created}, оновлено ${f.updated}, закінчились ${f.outOfStock}${f.errors ? `, помилок ${f.errors}` : ""}${f.complete ? "" : " (не встиг за один запуск — залишки не перевірено)"}`,
    );
    await sendTelegram(`🔄 <b>Оновлення каталогу</b>\n${lines.join("\n")}`);
  }
  return Response.json({ feeds });
}
