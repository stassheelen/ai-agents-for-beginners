import { z } from "zod";
import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { invalidateStore } from "@/lib/cache";

const INACTIVE: OrderStatus[] = ["CANCELLED", "RETURNED"];

export const orderUpdateSchema = z.object({
  id: z.string(),
  status: z.enum(["NEW", "CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"]).optional(),
  paymentStatus: z.enum(["PENDING", "PAID", "FAILED", "REFUNDED"]).optional(),
  trackingNumber: z.string().trim().max(60).optional().nullable(),
  adminNote: z.string().trim().max(2000).optional().nullable(),
});

export type OrderUpdateInput = z.input<typeof orderUpdateSchema>;

/** A message the caller can show as is (order missing, stock can't be re-reserved). */
export class OrderUpdateError extends Error {}

/**
 * Status / payment / tracking / note change of one order. Cancelling or returning puts the items back in stock
 * (and takes them off the customer's totals); reopening reserves them again. Caller checks permissions.
 */
export async function applyOrderUpdate(input: OrderUpdateInput): Promise<{ restocked: boolean }> {
  const d = orderUpdateSchema.parse(input);
  const order = await prisma.order.findUnique({ where: { id: d.id }, include: { items: true } });
  if (!order) throw new OrderUpdateError("Замовлення не знайдено");
  const wasActive = !INACTIVE.includes(order.status);
  const willBeActive = d.status ? !INACTIVE.includes(d.status) : wasActive;

  await prisma.$transaction(async (tx) => {
    if (wasActive && !willBeActive) {
      // return items to stock
      for (const i of order.items) {
        if (i.variantId) await tx.productVariant.updateMany({ where: { id: i.variantId }, data: { stock: { increment: i.quantity } } });
        if (i.productId) await tx.product.updateMany({ where: { id: i.productId, salesCount: { gte: i.quantity } }, data: { salesCount: { decrement: i.quantity } } });
      }
      if (order.customerId) await tx.customer.update({ where: { id: order.customerId }, data: { ordersCount: { decrement: 1 }, totalSpent: { decrement: order.total } } });
    } else if (!wasActive && willBeActive) {
      // re-reserve stock
      for (const i of order.items) {
        if (!i.variantId) continue;
        const r = await tx.productVariant.updateMany({ where: { id: i.variantId, stock: { gte: i.quantity } }, data: { stock: { decrement: i.quantity } } });
        if (r.count === 0) throw new OrderUpdateError(`Недостатньо залишку, щоб відновити: ${i.name} (${i.sku})`);
        if (i.productId) await tx.product.updateMany({ where: { id: i.productId }, data: { salesCount: { increment: i.quantity } } });
      }
      if (order.customerId) await tx.customer.update({ where: { id: order.customerId }, data: { ordersCount: { increment: 1 }, totalSpent: { increment: order.total } } });
    }
    await tx.order.update({
      where: { id: d.id },
      data: {
        ...(d.status ? { status: d.status } : {}),
        ...(d.paymentStatus ? { paymentStatus: d.paymentStatus } : {}),
        ...(d.trackingNumber !== undefined ? { trackingNumber: d.trackingNumber || null } : {}),
        ...(d.adminNote !== undefined ? { adminNote: d.adminNote || null } : {}),
      },
    });
  });
  if (wasActive !== willBeActive) invalidateStore();
  return { restocked: wasActive && !willBeActive };
}
