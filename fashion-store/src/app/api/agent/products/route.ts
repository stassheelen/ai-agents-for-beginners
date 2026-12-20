import type { Prisma, ProductStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { agentError, agentGuard } from "@/lib/agent-auth";
import { productJson, PRODUCT_SELECT } from "../serialize";

export const dynamic = "force-dynamic";

const STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"];

/**
 * Products with sizes and stock. Query: q (name / SKU / supplier SKU) · status · supplier · outOfStock=1 ·
 * sort=new|sales|price · limit (≤200) · offset.
 */
export async function GET(req: Request) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  try {
    const q = new URL(req.url).searchParams;
    const text = q.get("q")?.trim();
    const status = q.get("status");
    const where: Prisma.ProductWhereInput = {
      ...(text ? { OR: [{ name: { contains: text, mode: "insensitive" } }, { sku: { contains: text, mode: "insensitive" } }, { supplierSku: { contains: text, mode: "insensitive" } }] } : {}),
      ...(status && STATUSES.includes(status) ? { status: status as ProductStatus } : {}),
      ...(q.get("supplier") ? { supplier: q.get("supplier")! } : {}),
      ...(q.get("outOfStock") === "1" ? { variants: { none: { stock: { gt: 0 } } } } : {}),
    };
    const sort = q.get("sort");
    const orderBy: Prisma.ProductOrderByWithRelationInput = sort === "sales" ? { salesCount: "desc" } : sort === "price" ? { price: "asc" } : { createdAt: "desc" };
    const take = Math.min(200, Math.max(1, Number(q.get("limit")) || 50));
    const skip = Math.max(0, Number(q.get("offset")) || 0);
    const [total, rows] = await Promise.all([prisma.product.count({ where }), prisma.product.findMany({ where, orderBy, take, skip, select: PRODUCT_SELECT })]);
    return Response.json({ total, products: rows.map(productJson) });
  } catch (e) {
    return agentError(e);
  }
}
