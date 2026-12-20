"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { addSupplierSource, deleteSupplierSource } from "@/actions/admin/suppliers";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, EmptyState } from "@/components/ui/misc";
import { SyncSuppliersButton } from "./delete-empty-products";
import { useAdminAction } from "./use-action";

type Source = { id?: string; name: string; url: string; lastSyncAt: string | null; lastResult: string | null };

export function SuppliersManager({ sources }: { sources: Source[] }) {
  const { run, pending } = useAdminAction();
  const [name, setName] = React.useState("");
  const [url, setUrl] = React.useState("");
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Додати постачальника</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await run(() => addSupplierSource({ name, url }));
              if (res?.ok) {
                setName("");
                setUrl("");
              }
            }}
          >
            <div className="space-y-1.5">
              <Label>Назва *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="AGER" required maxLength={60} />
            </div>
            <div className="space-y-1.5">
              <Label>Посилання на прайс або XML-фід *</Label>
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://ager.ua/download/ager_actual_price_and_stock.xls" required type="url" />
            </div>
            <Button type="submit" size="sm" disabled={pending}>
              <Plus /> Додати
            </Button>
          </form>
          <p className="mt-3 text-xs text-muted-foreground">
            Підходить прайс Ager (.xls) або XML/YML-фід (Prom, Rozetka, Horoshop). Кожен постачальник отримує кнопку «Оновити з …» і щоночі оновлюється автоматично.
          </p>
        </CardContent>
      </Card>

      <Card>
        {sources.length === 0 ? (
          <EmptyState title="Постачальників ще немає" />
        ) : (
          <ul className="divide-y divide-border">
            {sources.map((s) => (
              <li key={s.url} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium">{s.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{s.url}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {s.lastSyncAt ? `Останнє оновлення: ${new Date(s.lastSyncAt).toLocaleString("uk-UA")}${s.lastResult ? ` — ${s.lastResult}` : ""}` : "Ще не оновлювався"}
                    {!s.id && " · задано в налаштуваннях Vercel (FEED_URLS)"}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <SyncSuppliersButton name={s.name} url={s.url} />
                  {s.id && (
                    <button
                      className="p-1.5 hover:bg-muted hover:text-destructive"
                      aria-label={`Видалити ${s.name}`}
                      disabled={pending}
                      onClick={() => confirm(`Видалити постачальника «${s.name}»? Товари залишаться на сайті.`) && run(() => deleteSupplierSource(s.id!))}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
