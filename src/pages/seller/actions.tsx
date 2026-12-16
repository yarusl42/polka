import { useState } from "react";
import { toast } from "sonner";
import { Ban, PackageCheck, Truck, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/common";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ordersApi } from "@/lib/api";
import type { FulfillmentStatus } from "@/lib/db/schema";
import type { FulfillmentAction } from "@/lib/orderLogic";

export const NEXT_ACTION: Partial<Record<FulfillmentStatus, { action: FulfillmentAction; label: string; icon: React.ComponentType; done: string }>> = {
  placed: { action: "confirm", label: "Подтвердить заказ", icon: CheckCircle2, done: "Заказ подтверждён. Покупатель получил уведомление." },
  confirmed: { action: "pack", label: "Отметить как упакованный", icon: PackageCheck, done: "Отмечен как упакованный" },
  packed: { action: "ship", label: "Отправить в пункт выдачи", icon: Truck, done: "Отправлено. Пункт выдачи видит посылку во входящих." },
};

export function SellerActionButton({ fulfillmentId, status, size = "default", className }: { fulfillmentId: string; status: FulfillmentStatus; size?: "sm" | "default" | "lg"; className?: string }) {
  const [busy, setBusy] = useState(false);
  const next = NEXT_ACTION[status];
  if (!next) return null;
  const Icon = next.icon;
  return (
    <Button
      size={size}
      className={className}
      loading={busy}
      onClick={async (e) => {
        e.stopPropagation();
        setBusy(true);
        try {
          await ordersApi.fulfillmentAction(fulfillmentId, next.action);
          toast.success(next.done);
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {!busy && <Icon />} {next.label}
    </Button>
  );
}

const REASONS = ["Нет в наличии", "Товар повреждён на складе", "Не успеваем отправить вовремя", "Подозрение на мошенничество"];

export function SellerCancelButton({ fulfillmentId, status }: { fulfillmentId: string; status: FulfillmentStatus }) {
  const [reason, setReason] = useState(REASONS[0]);
  if (!["placed", "confirmed", "packed"].includes(status)) return null;
  return (
    <ConfirmAction
      trigger={<Button variant="outline" className="text-destructive hover:text-destructive"><Ban /> Отменить заказ</Button>}
      title="Отменить заказ?"
      description="Резерв товара снимется, а покупателю вернётся вся сумма. Это действие нельзя отменить."
      confirmLabel="Отменить заказ"
      destructive
      onConfirm={async () => {
        try {
          await ordersApi.fulfillmentAction(fulfillmentId, "cancel", reason);
          toast.success("Заказ отменён, деньги покупателю возвращены");
        } catch (e) {
          toast.error((e as Error).message);
        }
      }}
    >
      <div className="space-y-1.5">
        <Label>Причина (её увидит покупатель)</Label>
        <Select value={reason} onValueChange={setReason}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </ConfirmAction>
  );
}
