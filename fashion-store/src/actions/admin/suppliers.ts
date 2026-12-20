"use server";

import { z } from "zod";
import { prisma } from "@/lib/db";
import { actionError, requireAdmin, type ActionResult } from "@/lib/admin";

const SupplierInput = z.object({
  name: z.string().trim().min(1, "Вкажіть назву").max(60),
  url: z
    .string()
    .trim()
    .url("Некоректне посилання")
    .refine((u) => /^https?:\/\//i.test(u), "Посилання має починатися з http:// або https://"),
});

/** Adds a supplier price list / feed; it then gets its own "Оновити з …" button and joins the nightly sync. */
export async function addSupplierSource(input: { name: string; url: string }): Promise<ActionResult> {
  try {
    await requireAdmin();
    const data = SupplierInput.parse(input);
    await prisma.supplierSource.create({ data });
    return { ok: true, message: `Постачальника «${data.name}» додано` };
  } catch (e) {
    return actionError(e);
  }
}

/** Removes the source only — products already imported from it stay in the store. */
export async function deleteSupplierSource(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    await prisma.supplierSource.delete({ where: { id } });
    return { ok: true, message: "Постачальника видалено (товари залишились)" };
  } catch (e) {
    return actionError(e);
  }
}
