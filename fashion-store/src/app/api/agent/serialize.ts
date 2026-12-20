import type { Prisma } from "@prisma/client";

/** Shared JSON shapes of the agent API (money in UAH, not kopecks). Not a route: no route.ts here. */

export const ORDER_INCLUDE = { items: true } satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

export function orderJson(o: OrderRow) {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod,
    createdAt: o.createdAt,
    customer: { firstName: o.firstName, lastName: o.lastName, phone: o.phone, email: o.email },
    delivery: { method: o.deliveryMethod, provider: o.deliveryProvider, city: o.city, address: o.deliveryAddress, trackingNumber: o.trackingNumber },
    comment: o.comment,
    adminNote: o.adminNote,
    subtotal: o.subtotal / 100,
    shippingCost: o.shippingCost / 100,
    discount: o.discount / 100,
    total: o.total / 100,
    items: o.items.map((i) => ({
      name: i.name,
      sku: i.sku,
      color: i.color,
      size: i.size,
      quantity: i.quantity,
      unitPrice: i.unitPrice / 100,
      total: i.total / 100,
      supplier: i.supplier,
      supplierSku: i.supplierSku,
      supplierUrl: i.supplierUrl,
    })),
  };
}

export const PRODUCT_SELECT = {
  id: true,
  name: true,
  sku: true,
  slug: true,
  status: true,
  price: true,
  compareAtPrice: true,
  costPrice: true,
  featured: true,
  isNew: true,
  bestSeller: true,
  onSale: true,
  supplier: true,
  supplierSku: true,
  salesCount: true,
  updatedAt: true,
  variants: { select: { sku: true, size: true, stock: true, price: true, color: { select: { name: true } } } },
} satisfies Prisma.ProductSelect;
type ProductRow = Prisma.ProductGetPayload<{ select: typeof PRODUCT_SELECT }>;

export function productJson(p: ProductRow) {
  return {
    ...p,
    price: p.price / 100,
    compareAtPrice: p.compareAtPrice == null ? null : p.compareAtPrice / 100,
    costPrice: p.costPrice == null ? null : p.costPrice / 100,
    stock: p.variants.reduce((n, v) => n + v.stock, 0),
    variants: p.variants.map((v) => ({ sku: v.sku, color: v.color?.name ?? null, size: v.size, stock: v.stock, price: v.price == null ? null : v.price / 100 })),
  };
}
