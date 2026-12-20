import "server-only";
import * as XLSX from "xlsx";
import { parseFeedText, type Field, type ParsedRow } from "@/lib/importer";
import { fetchPublicUrl } from "@/lib/storage";
import { classifyProduct } from "@/lib/category-groups";
import { roundPriceMajor } from "@/lib/utils";

/**
 * Supplier catalogues by link: XML/YML feeds, or the Ager stock & price list (.xls) with drop-shipping
 * and retail prices, exact stock and photos. Rows come back in the importer's ParsedRow shape.
 */

const MAX_BYTES = 60 * 1024 * 1024;
export const MAX_PRICE_LIST_ROWS = 40_000;

/** Ager price list: which rows the store sells. Women's and unisex only; mark-downs and slow sellers left out. */
const AGER_GENDERS = new Set(["для женщин", "унисекс", "для жінок", "унісекс"]);
const AGER_SKIP_TYPES = new Set(["уценка", "уцінка"]);
const AGER_SKIP_LIQUIDITY = new Set(["неліквідний", "супер неліквідний"]);

const cell = (v: unknown) => (v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());
const num = (v: unknown) => {
  const n = Number(cell(v).replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/**
 * The price list links photos on a random subdomain (e.g. seiheegha8ive7ochi9p.ager.ua) that does not answer;
 * the same path on ager.ua serves the photo.
 */
export function agerPhotoUrl(raw: string) {
  return raw.replace(/^https?:\/\/[a-z0-9-]+\.ager\.ua\//i, "https://ager.ua/");
}

/** Reads the Ager stock & price list. Throws when the sheet does not look like one. */
export function parseAgerPriceList(buffer: Buffer): ParsedRow[] {
  const wb = XLSX.read(buffer, { type: "buffer", dense: true, cellHTML: false, cellFormula: false, cellStyles: false });
  const table = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
  const headerAt = table.findIndex((r) => r.some((c) => cell(c) === "Код") && r.some((c) => cell(c).startsWith("Ціна дропшип")));
  if (headerAt < 0) throw new Error("Це не прайс Ager: не знайдено колонок «Код» і «Ціна дропшиппінг»");
  const head = table[headerAt].map((c) => cell(c).replace(/\s*\*\s*$/, "").trim());
  const col = (name: string) => head.findIndex((h) => h === name || h.startsWith(name));
  const at = {
    code: col("Код"), barcode: col("Штрих-код"), name: col("Назва"), type: col("Товар"), kind: col("Вид"), brand: col("Бренд"),
    size: col("Розмір"), color: col("Колір"), country: col("Країна виробника"), gender: col("Gender"), season: col("Сезонність"),
    material: col("Склад"), dims: col("Виміри вироба"), qty: col("Кількість"), cost: col("Ціна дропшиппінг"), retail: col("Ціна роздрібна"),
    liquidity: col("Ликвидность по продаже"),
  };
  const photoCols = head.map((h, i) => (/^Фото #\d+/.test(h) ? i : -1)).filter((i) => i >= 0);

  const rows: ParsedRow[] = [];
  for (let r = headerAt + 1; r < table.length; r++) {
    const x = table[r];
    const code = cell(x[at.code]);
    const name = cell(x[at.name]);
    const retail = num(x[at.retail]);
    if (!code || !name || retail <= 0) continue;
    if (!AGER_GENDERS.has(cell(x[at.gender]).toLowerCase())) continue;
    if (AGER_SKIP_TYPES.has(cell(x[at.type]).toLowerCase())) continue;
    const liquidity = cell(x[at.liquidity]);
    if (AGER_SKIP_LIQUIDITY.has(liquidity.toLowerCase())) continue;

    const size = cell(x[at.size]);
    const color = cell(x[at.color]);
    const barcode = cell(x[at.barcode]).replace(/\.0+$/, "");
    const { group, type } = classifyProduct(name, [cell(x[at.type]), cell(x[at.kind])]);
    const material = cell(x[at.material]);
    const country = cell(x[at.country]);
    const dims = cell(x[at.dims]).replace(/;\s*/g, "; ").replace(/;\s*$/, "");
    const data: Partial<Record<Field, string>> = {
      // Barcodes are per size and colour and stay the same between price lists.
      sku: barcode ? `AGER-${barcode}` : `AGER-${code}-${color}-${size}`,
      parentSku: `AGER-${code}`,
      name,
      category: group,
      subcategory: type ?? undefined,
      color: color || undefined,
      size: size || undefined,
      price: String(roundPriceMajor(retail)),
      cost: String(num(x[at.cost]) || ""),
      stock: String(Math.max(0, Math.floor(num(x[at.qty])))),
      description: [material && `Склад: ${material}`, dims && `Заміри: ${dims}`, country && `Країна виробника: ${country === "Украина" ? "Україна" : country}`].filter(Boolean).join("\n") || undefined,
      images: photoCols.map((i) => agerPhotoUrl(cell(x[i]))).filter((u) => /^https?:\/\//i.test(u)).join(" ") || undefined,
      status: "published",
      brand: cell(x[at.brand]) || undefined,
      material: material || undefined,
      tags: cell(x[at.season]) || undefined,
      isNew: liquidity === "Новий" ? "так" : "ні",
      bestSeller: liquidity === "Супер ліквідний" ? "так" : "ні",
      supplier: "AGER",
      supplierSku: code,
    };
    for (const k of Object.keys(data) as Field[]) if (data[k] === undefined || data[k] === "") delete data[k];
    rows.push({ row: r + 1, data });
  }
  if (!rows.length) throw new Error("У прайсі не знайдено жіночих товарів у наявності");
  if (rows.length > MAX_PRICE_LIST_ROWS) throw new Error(`Забагато рядків у прайсі (${rows.length}, максимум ${MAX_PRICE_LIST_ROWS})`);
  return rows;
}

const cache = new Map<string, { at: number; rows: ParsedRow[] }>();

/**
 * Downloads a supplier source and returns its rows: an Excel price list (.xls/.xlsx, Ager format) or an
 * XML/YML feed. Cached for 10 minutes so a chunked import reads one snapshot instead of re-downloading.
 */
export async function loadSupplierRows(rawUrl: string): Promise<ParsedRow[]> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error("Некоректне посилання");
  }
  const hit = cache.get(url.href);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.rows;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  let buffer: Buffer;
  try {
    const res = await fetchPublicUrl(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`Файл постачальника недоступний (${res.status})`);
    if (Number(res.headers.get("content-length") || 0) > MAX_BYTES) throw new Error("Файл більше 60 МБ");
    buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > MAX_BYTES) throw new Error("Файл більше 60 МБ");
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("Постачальник не відповів за 2 хвилини");
    throw e;
  } finally {
    clearTimeout(timer);
  }

  // .xls starts with the OLE signature D0 CF 11 E0, .xlsx is a zip ("PK").
  const isExcel = (buffer[0] === 0xd0 && buffer[1] === 0xcf) || (buffer[0] === 0x50 && buffer[1] === 0x4b);
  let rows: ParsedRow[];
  if (isExcel) rows = parseAgerPriceList(buffer);
  else {
    rows = parseFeedText(buffer.toString("utf8")).rows;
    // Feeds without a shop name: the feed's site is the supplier.
    const host = url.hostname.replace(/^www\./, "");
    for (const r of rows) r.data.supplier ??= host;
  }
  cache.clear();
  cache.set(url.href, { at: Date.now(), rows });
  return rows;
}
