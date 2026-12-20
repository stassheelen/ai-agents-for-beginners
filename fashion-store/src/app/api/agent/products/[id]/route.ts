import { z } from "zod";
import { prisma } from "@/lib/db";
import { agentError, agentGuard } from "@/lib/agent-auth";
import { invalidateStore } from "@/lib/cache";
import { productJson, PRODUCT_SELECT } from "../../serialize";

export const dynamic = "force-dynamic";

const patch = z
  .object({
    status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]),
    price: z.number().positive().max(1_000_000),
    compareAtPrice: z.number().positive().max(1_000_000).nullable(),
    featured: z.boolean(),
    isNew: z.boolean(),
    bestSeller: z.boolean(),
    onSale: z.boolean(),
  })
  .partial()
  .strict();

/** Product by id or SKU. */
function findProduct(key: string) {
  return prisma.product.findFirst({ where: { OR: [{ id: key }, { sku: key }] }, select: PRODUCT_SELECT });
}

export async function GET(req: Request, ctx: RouteContext<"/api/agent/products/[id]">) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  const p = await findProduct(decodeURIComponent((await ctx.params).id));
  return p ? Response.json({ product: productJson(p) }) : Response.json({ error: "Not found" }, { status: 404 });
}

/** Body (all optional, prices in UAH): { status, price, compareAtPrice, featured, isNew, bestSeller, onSale }. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/agent/products/[id]">) {
  const denied = await agentGuard(req);
  if (denied) return denied;
  try {
    const p = await findProduct(decodeURIComponent((await ctx.params).id));
    if (!p) return Response.json({ error: "Not found" }, { status: 404 });
    const d = patch.parse(await req.json().catch(() => ({})));
    const price = d.price !== undefined ? Math.round(d.price * 100) : p.price;
    const compareAt = d.compareAtPrice === undefined ? p.compareAtPrice : d.compareAtPrice === null ? null : Math.round(d.compareAtPrice * 100);
    await prisma.product.update({
      where: { id: p.id },
      data: {
        ...(d.status ? { status: d.status } : {}),
        ...(d.price !== undefined ? { price } : {}),
        // An old price not above the new one means no discount.
        ...(d.price !== undefined || d.compareAtPrice !== undefined ? { compareAtPrice: compareAt != null && compareAt > price ? compareAt : null } : {}),
        ...(d.featured !== undefined ? { featured: d.featured } : {}),
        ...(d.isNew !== undefined ? { isNew: d.isNew } : {}),
        ...(d.bestSeller !== undefined ? { bestSeller: d.bestSeller } : {}),
        ...(d.onSale !== undefined ? { onSale: d.onSale } : {}),
      },
    });
    invalidateStore();
    return Response.json({ product: productJson((await findProduct(p.id))!) });
  } catch (e) {
    return agentError(e);
  }
}
