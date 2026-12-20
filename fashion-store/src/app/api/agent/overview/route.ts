import { prisma } from "@/lib/db";
import { agentError, agentGuard } from "@/lib/agent-auth";
import { listSupplierSources } from "@/lib/supplier-sync";

export const dynamic = "force-dynamic";

/** Store at a glance: catalog counts, orders by status, 24h/30-day sales, newest orders, suppliers' last sync. */
export async function GET(req: Request) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  try {
    const dayAgo = new Date(Date.now() - 24 * 3600_000);
    const monthAgo = new Date(Date.now() - 30 * 24 * 3600_000);
    const active = { status: { notIn: ["CANCELLED", "RETURNED"] as ("CANCELLED" | "RETURNED")[] } };
    const [products, published, outOfStock, byStatus, day, month, latest, suppliers] = await Promise.all([
      prisma.product.count(),
      prisma.product.count({ where: { status: "PUBLISHED" } }),
      prisma.product.count({ where: { status: "PUBLISHED", variants: { none: { stock: { gt: 0 } } } } }),
      prisma.order.groupBy({ by: ["status"], _count: true }),
      prisma.order.aggregate({ where: { ...active, createdAt: { gte: dayAgo } }, _count: true, _sum: { total: true } }),
      prisma.order.aggregate({ where: { ...active, createdAt: { gte: monthAgo } }, _count: true, _sum: { total: true } }),
      prisma.order.findMany({ orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, status: true, paymentStatus: true, total: true, firstName: true, lastName: true, city: true, createdAt: true } }),
      listSupplierSources(),
    ]);
    return Response.json({
      catalog: { products, published, publishedOutOfStock: outOfStock },
      ordersByStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      sales: {
        last24h: { orders: day._count, totalUAH: (day._sum.total ?? 0) / 100 },
        last30d: { orders: month._count, totalUAH: (month._sum.total ?? 0) / 100 },
      },
      latestOrders: latest.map((o) => ({ ...o, total: o.total / 100 })),
      suppliers: suppliers.map((s) => ({ name: s.name, url: s.url, lastSyncAt: s.lastSyncAt ?? null, lastResult: s.lastResult ?? null })),
    });
  } catch (e) {
    return agentError(e);
  }
}
