import { formatSyncReport, syncSupplierFeeds } from "@/lib/supplier-sync";
import { sendTelegram } from "@/lib/telegram";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Stop starting new import chunks after this, so the function finishes inside maxDuration. */
const TIME_BUDGET_MS = 230_000;

/** Daily supplier sync (Vercel Cron, see vercel.json); a summary goes to the owner's Telegram. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });

  const feeds = await syncSupplierFeeds(TIME_BUDGET_MS);
  if (feeds.length) await sendTelegram(`🔄 <b>Оновлення каталогу</b>\n${formatSyncReport(feeds).join("\n")}`);
  return Response.json({ feeds });
}
