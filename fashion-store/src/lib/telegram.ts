import "server-only";
import { prisma } from "@/lib/db";
import { formatMoney, siteUrl } from "@/lib/utils";

/** Owner notifications through a Telegram bot (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID). Silent no-op until both are set. */
export const telegramEnabled = () => Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim());

export const tgEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Sends an HTML message; never throws (a failed notification must not break checkout or a sync). */
export async function sendTelegram(html: string): Promise<boolean> {
  if (!telegramEnabled()) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN!.trim()}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID!.trim(), text: html.slice(0, 4000), parse_mode: "HTML", disable_web_page_preview: true }),
      signal: controller.signal,
    });
    if (!res.ok) console.warn("telegram", res.status, await res.text().catch(() => ""));
    return res.ok;
  } catch (e) {
    console.warn("telegram", e);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * New-order message for the owner: buyer, delivery and payment, then the lines grouped by supplier
 * with the supplier's article and link — ready to pass on to the supplier.
 */
export async function notifyNewOrder(orderId: string) {
  if (!telegramEnabled()) return;
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: { include: { product: { select: { supplier: true, supplierSku: true, supplierUrl: true } } } } },
  });
  if (!o) return;
  const e = tgEscape;
  const bySupplier = new Map<string, string[]>();
  for (const i of o.items) {
    const supplier = i.supplier || i.product?.supplier || "Постачальник не вказаний";
    const sku = i.supplierSku || i.product?.supplierSku || i.sku;
    const url = i.supplierUrl || i.product?.supplierUrl;
    const details = [i.color, i.size && `розмір ${i.size}`].filter(Boolean).join(", ");
    const line = `• ${e(i.name)} — арт. <code>${e(sku)}</code>${details ? `, ${e(details)}` : ""} × ${i.quantity}${url ? `\n  ${e(url)}` : ""}`;
    bySupplier.set(supplier, [...(bySupplier.get(supplier) ?? []), line]);
  }
  const text = [
    `🛍 <b>Нове замовлення №${o.number}</b> — ${e(formatMoney(o.total, o.currency))}`,
    `👤 ${e(`${o.firstName} ${o.lastName}`.trim())}, ${e(o.phone)}`,
    `🚚 ${e([o.city, o.deliveryAddress].filter(Boolean).join(", "))}`,
    `💳 ${o.paymentMethod === "cod" ? "Накладений платіж" : "Оплата карткою"}`,
    o.comment ? `💬 ${e(o.comment)}` : "",
    ...[...bySupplier].map(([s, lines]) => `\n📦 <b>${e(s)}</b>\n${lines.join("\n")}`),
    `\n${e(siteUrl(`/admin/orders/${o.id}`))}`,
  ]
    .filter(Boolean)
    .join("\n");
  await sendTelegram(text);
}
