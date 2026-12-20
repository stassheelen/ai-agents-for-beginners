"use client";

import * as React from "react";
import { Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { createAgentToken, revokeAgentTokens } from "@/actions/admin/agent";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/misc";
import { useAdminAction } from "./use-action";

/** Settings card: create / revoke the API key that lets Claude manage the store through /api/agent/*. */
export function AgentApiCard({ active, lastUsedAt }: { active: boolean; lastUsedAt: string | null }) {
  const { run, pending } = useAdminAction();
  const [token, setToken] = React.useState<string | null>(null);
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle>API для керування магазином (Claude)</CardTitle>
        <span className="text-xs text-muted-foreground">
          {active ? `Увімкнено${lastUsedAt ? ` · останній запит ${new Date(lastUsedAt).toLocaleString("uk-UA")}` : " · ще не використовувався"}` : "Вимкнено"}
        </span>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Ключ дає доступ до замовлень, товарів, цін і постачальників через /api/agent. Не надсилайте його в чат — вставте лише у захищену форму Claude.
        </p>
        {token && (
          <div className="space-y-2 border border-border bg-muted/40 p-3">
            <p className="font-medium">Скопіюйте ключ зараз — більше він не показуватиметься:</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all text-xs">{token}</code>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigator.clipboard.writeText(token).then(() => toast.success("Скопійовано"), () => toast.error("Не вдалося скопіювати"))}
              >
                <Copy /> Копіювати
              </Button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={pending}
            onClick={async () => {
              if (active && !confirm("Створити новий ключ? Старий одразу перестане діяти.")) return;
              const res = await run(() => createAgentToken(), { silent: true });
              if (res?.ok && res.data) setToken(res.data.token);
            }}
          >
            <KeyRound /> {active ? "Створити новий ключ" : "Створити ключ"}
          </Button>
          {active && (
            <Button
              size="sm"
              variant="outline"
              className="text-destructive"
              disabled={pending}
              onClick={() => {
                if (!confirm("Вимкнути доступ через API?")) return;
                setToken(null);
                run(() => revokeAgentTokens());
              }}
            >
              Вимкнути
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
