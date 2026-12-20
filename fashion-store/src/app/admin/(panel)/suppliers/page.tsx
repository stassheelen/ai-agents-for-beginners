import { PageHeader } from "@/components/admin/shell";
import { SuppliersManager } from "@/components/admin/suppliers-manager";
import { listSupplierSources } from "@/lib/supplier-sync";

export const metadata = { title: "Постачальники" };

export default async function SuppliersPage() {
  const sources = await listSupplierSources();
  return (
    <>
      <PageHeader title="Постачальники" description="Прайси та фіди постачальників: ціни, залишки й нові моделі оновлюються щоночі або кнопкою." />
      <SuppliersManager
        sources={sources.map((s) => ({
          id: s.id,
          name: s.name,
          url: s.url,
          lastSyncAt: s.lastSyncAt ? s.lastSyncAt.toISOString() : null,
          lastResult: s.lastResult ?? null,
        }))}
      />
    </>
  );
}
