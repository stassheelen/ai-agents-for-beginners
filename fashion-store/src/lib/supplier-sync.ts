import { Prisma } from "@prisma/client";
import { commitImport, type ParsedRow } from "@/lib/importer";
import { loadSupplierRows } from "@/lib/supplier-source";
import { prisma } from "@/lib/db";
import { invalidateStore } from "@/lib/cache";
import { tgEscape } from "@/lib/telegram";
import { toMinor } from "@/lib/utils";

export type FeedReport = {
  url: string;
  supplier?: string;
  refreshed: number;
  created: number;
  pendingNew: number;
  outOfStock: number;
  complete: boolean;
  error?: string;
};

export type SupplierSourceInfo = { id?: string; name: string; url: string; lastSyncAt?: Date | null; lastResult?: string | null };

/** Sources from the FEED_URLS env (set in Vercel), separated by spaces or commas. */
function envFeedUrls() {
  return (process.env.FEED_URLS ?? "").split(/[\s,]+/).filter(Boolean);
}

/** "https://ager.ua/…" → "Ager": a label for a source that only has a link. */
export function nameFromUrl(url: string) {
  try {
    const label = new URL(url).hostname.replace(/^www\./, "").split(".")[0];
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch {
    return url;
  }
}

/** Every supplier source: the ones added in admin → Постачальники, then FEED_URLS links not already among them. */
export async function listSupplierSources(): Promise<SupplierSourceInfo[]> {
  const saved = await prisma.supplierSource.findMany({ orderBy: { createdAt: "asc" } });
  const known = new Set(saved.map((s) => s.url));
  return [...saved, ...envFeedUrls().filter((url) => !known.has(url)).map((url) => ({ name: nameFromUrl(url), url }))];
}

/**
 * Supplier sync, used by the daily cron (all sources) and the admin "Оновити з …" buttons (one source):
 *  1. sizes/colours already in the store get stock, price and cost in a few bulk statements;
 *  2. new ones go through the normal importer (photos, categories), as many as fit in `budgetMs` —
 *     the rest follow on the next run;
 *  3. once nothing new is left, that supplier's sizes missing from the source get stock 0 (nothing is deleted).
 */
export async function syncSupplierFeeds(budgetMs: number, sources?: SupplierSourceInfo[]): Promise<FeedReport[]> {
  const started = Date.now();
  const feeds: FeedReport[] = [];

  // Photos imported from Ager's dead photo subdomain: point them at ager.ua, where the same path works.
  await prisma.$executeRaw`UPDATE "ProductImage" SET "url" = regexp_replace("url", '^https?://[a-z0-9-]+[.]ager[.]ua/', 'https://ager.ua/')
    WHERE "url" ~ '^https?://[a-z0-9-]+[.]ager[.]ua/'`;

  for (const source of sources ?? (await listSupplierSources())) {
    const { url } = source;
    const report: FeedReport = { url, refreshed: 0, created: 0, pendingNew: 0, outOfStock: 0, complete: false };
    feeds.push(report);
    try {
      const rows = await loadSupplierRows(url);
      const supplier = rows[0]?.data.supplier;
      report.supplier = supplier;
      const skus = rows.map((r) => r.data.sku).filter((s): s is string => Boolean(s));
      const existing = new Set((await prisma.productVariant.findMany({ where: { sku: { in: skus } }, select: { sku: true } })).map((v) => v.sku));

      report.refreshed = await refreshExisting(rows.filter((r) => existing.has(r.data.sku!)), supplier);

      const fresh = rows.filter((r) => !existing.has(r.data.sku!));
      let done = fresh.length === 0;
      for (let chunk = 0; !done && Date.now() - started < budgetMs; chunk++) {
        const res = await commitImport(fresh, { chunk });
        report.created += res.created;
        done = Boolean(res.done);
        report.pendingNew = Math.max(0, (res.totalGroups ?? 0) - (res.processedGroups ?? 0));
      }

      // Only when the whole source is in the store: whatever of this supplier is missing has sold out there.
      if (done && supplier && skus.length) {
        const { count } = await prisma.productVariant.updateMany({
          where: { product: { supplier }, sku: { notIn: skus }, stock: { gt: 0 } },
          data: { stock: 0 },
        });
        report.outOfStock = count;
      }
      report.complete = done;
    } catch (e) {
      report.error = e instanceof Error ? e.message : "Помилка";
    }
    if (source.id) {
      await prisma.supplierSource
        .update({ where: { id: source.id }, data: { lastSyncAt: new Date(), lastResult: summarize(report) } })
        .catch(() => undefined);
    }
  }

  invalidateStore();
  return feeds;
}

/** Short plain-text result of one source's pass (shown on the suppliers page). */
function summarize(f: FeedReport) {
  if (f.error) return `Помилка: ${f.error}`;
  return `оновлено ${f.refreshed}, нових ${f.created}, закінчились ${f.outOfStock}${f.complete ? "" : `, ще ${f.pendingNew} нових моделей`}`;
}

/** One line per source for the Telegram summary. */
export function formatSyncReport(feeds: FeedReport[]) {
  return feeds.map((f) => {
    const name = tgEscape(f.supplier ?? nameFromUrl(f.url));
    if (f.error) return `❌ ${name}: ${tgEscape(f.error)}`;
    return `${f.complete ? "✅" : "⏳"} ${name}: ${tgEscape(summarize(f))}${f.complete ? "" : " — завтра"}`;
  });
}

/** Stock, price and purchase price of variants already in the store, in batches of plain UPDATE … FROM (VALUES …). */
async function refreshExisting(rows: ParsedRow[], supplier: string | undefined) {
  if (!rows.length) return 0;
  const variants = rows.map((r) => ({
    sku: r.data.sku!,
    stock: Math.max(0, parseInt(r.data.stock ?? "0", 10) || 0),
    price: toMinor(r.data.price) ?? 0,
  }));
  // Product price = cheapest size, cost from the source; the product is found by its model SKU.
  const products = new Map<string, { price: number; cost: number | null }>();
  for (const r of rows) {
    const key = r.data.parentSku || r.data.sku!;
    const price = toMinor(r.data.price) ?? 0;
    const cost = r.data.cost ? toMinor(r.data.cost) : null;
    const p = products.get(key);
    products.set(key, { price: p ? Math.min(p.price, price) : price, cost: p?.cost ?? cost });
  }

  let updated = 0;
  for (let i = 0; i < variants.length; i += 1000) {
    const values = Prisma.join(variants.slice(i, i + 1000).map((v) => Prisma.sql`(${v.sku}, ${v.stock}::int, ${v.price}::int)`));
    updated += await prisma.$executeRaw`UPDATE "ProductVariant" AS v SET "stock" = d.stock, "price" = d.price, "updatedAt" = now()
      FROM (VALUES ${values}) AS d(sku, stock, price) WHERE v."sku" = d.sku`;
  }
  const list = [...products];
  for (let i = 0; i < list.length; i += 1000) {
    const values = Prisma.join(list.slice(i, i + 1000).map(([sku, p]) => Prisma.sql`(${sku}, ${p.price}::int, ${p.cost}::int)`));
    await prisma.$executeRaw`UPDATE "Product" AS p SET "price" = d.price, "costPrice" = COALESCE(d.cost, p."costPrice"), "updatedAt" = now()
      FROM (VALUES ${values}) AS d(sku, price, cost) WHERE p."sku" = d.sku`;
  }
  // A size priced like its product carries no override (same convention as the importer).
  if (supplier) {
    await prisma.$executeRaw`UPDATE "ProductVariant" AS v SET "price" = NULL FROM "Product" AS p
      WHERE v."productId" = p."id" AND p."supplier" = ${supplier} AND v."price" = p."price"`;
  }
  return updated;
}
