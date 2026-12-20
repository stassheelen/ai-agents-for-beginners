"use server";

import type { OrderStatus } from "@prisma/client";
import { actionError, requireAdmin, type ActionResult } from "@/lib/admin";
import { applyOrderUpdate, OrderUpdateError, type OrderUpdateInput } from "@/lib/order-update";

export async function updateOrder(input: OrderUpdateInput): Promise<ActionResult> {
  try {
    await requireAdmin();
    const { restocked } = await applyOrderUpdate(input);
    return { ok: true, message: restocked ? "Замовлення оновлено — товари повернуто на склад" : "Замовлення оновлено" };
  } catch (e) {
    if (e instanceof OrderUpdateError) return { ok: false, error: e.message };
    return actionError(e);
  }
}

export async function bulkOrderStatus(ids: string[], status: OrderStatus): Promise<ActionResult> {
  let failed = 0;
  for (const id of ids) {
    const r = await updateOrder({ id, status });
    if (!r.ok) failed++;
  }
  return failed ? { ok: false, error: `Не вдалося оновити замовлень: ${failed}` } : { ok: true, message: `Оновлено замовлень: ${ids.length}` };
}
