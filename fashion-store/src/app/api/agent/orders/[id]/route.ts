import { prisma } from "@/lib/db";
import { agentError, agentGuard } from "@/lib/agent-auth";
import { applyOrderUpdate, OrderUpdateError } from "@/lib/order-update";
import { orderJson, ORDER_INCLUDE } from "../../serialize";

export const dynamic = "force-dynamic";

/** One order by id or by its number ("1042"). */
async function findOrder(key: string) {
  return /^\d{1,9}$/.test(key)
    ? prisma.order.findUnique({ where: { number: Number(key) }, include: ORDER_INCLUDE })
    : prisma.order.findUnique({ where: { id: key }, include: ORDER_INCLUDE });
}

export async function GET(req: Request, ctx: RouteContext<"/api/agent/orders/[id]">) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  const order = await findOrder((await ctx.params).id);
  return order ? Response.json({ order: orderJson(order) }) : Response.json({ error: "Not found" }, { status: 404 });
}

/**
 * Body (all optional): { status, paymentStatus, trackingNumber, adminNote }. Same rules as the admin order page:
 * cancelling/returning puts the items back in stock, reopening reserves them again.
 */
export async function PATCH(req: Request, ctx: RouteContext<"/api/agent/orders/[id]">) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  try {
    const order = await findOrder((await ctx.params).id);
    if (!order) return Response.json({ error: "Not found" }, { status: 404 });
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const { restocked } = await applyOrderUpdate({
      id: order.id,
      status: body.status as never,
      paymentStatus: body.paymentStatus as never,
      trackingNumber: body.trackingNumber as string | null | undefined,
      adminNote: body.adminNote as string | null | undefined,
    });
    const fresh = await findOrder(order.id);
    return Response.json({ order: fresh && orderJson(fresh), restocked });
  } catch (e) {
    if (e instanceof OrderUpdateError) return Response.json({ error: e.message }, { status: 409 });
    return agentError(e);
  }
}
