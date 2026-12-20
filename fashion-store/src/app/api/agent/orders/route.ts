import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { agentError, agentGuard } from "@/lib/agent-auth";
import { orderJson, ORDER_INCLUDE } from "../serialize";

export const dynamic = "force-dynamic";

const STATUSES = ["NEW", "CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"];

/** Orders, newest first, with items and their supplier. Query: status=NEW,CONFIRMED · limit (≤100) · since (ISO date). */
export async function GET(req: Request) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  try {
    const q = new URL(req.url).searchParams;
    const status = (q.get("status") ?? "").split(",").filter((s) => STATUSES.includes(s)) as OrderStatus[];
    const limit = Math.min(100, Math.max(1, Number(q.get("limit")) || 20));
    const since = q.get("since") ? new Date(q.get("since")!) : null;
    const orders = await prisma.order.findMany({
      where: { ...(status.length ? { status: { in: status } } : {}), ...(since && !isNaN(+since) ? { createdAt: { gte: since } } : {}) },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: ORDER_INCLUDE,
    });
    return Response.json({ orders: orders.map(orderJson) });
  } catch (e) {
    return agentError(e);
  }
}
