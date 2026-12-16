import { useState } from "react";
import { toast } from "sonner";
import { Ban, PackageCheck, Truck, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/common";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { sellerApi } from "@/lib/api";
import type { FulfillmentStatus } from "@/lib/types";
import { CANCEL_REASON_LABEL, SELLER_CANCEL_REASONS } from "@/lib/orderLogic";
import { t } from "@/i18n";

export const NEXT_ACTION: Partial<Record<FulfillmentStatus, { action: "confirm" | "pack" | "ship"; label: string; icon: React.ComponentType; done: string }>> = {
  placed: { action: "confirm", label: t("seller.actions.confirmOrder"), icon: CheckCircle2, done: t("seller.actions.orderConfirmedCustomerHas") },
  confirmed: { action: "pack", label: t("seller.actions.markPacked"), icon: PackageCheck, done: t("seller.actions.markedPacked") },
  packed: { action: "ship", label: t("seller.actions.shipPickupPoint"), icon: Truck, done: t("seller.actions.shippedPickupPointSees") },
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
          await sellerApi.fulfillmentAction(fulfillmentId, next.action);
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


export function SellerCancelButton({ fulfillmentId, status }: { fulfillmentId: string; status: FulfillmentStatus }) {
  const [reason, setReason] = useState<string>(SELLER_CANCEL_REASONS[0]);
  if (!["placed", "confirmed", "packed"].includes(status)) return null;
  return (
    <ConfirmAction
      trigger={<Button variant="outline" className="text-destructive hover:text-destructive"><Ban /> {" "}{t("seller.actions.cancelOrder")}</Button>}
      title={t("seller.actions.cancelOrder2")}
      description={t("seller.actions.stockReservationReleasedCustomer")}
      confirmLabel={t("seller.actions.cancelOrder")}
      destructive
      onConfirm={async () => {
        try {
          await sellerApi.fulfillmentAction(fulfillmentId, "cancel", reason);
          toast.success(t("seller.actions.orderCancelledCustomerHas"));
        } catch (e) {
          toast.error((e as Error).message);
        }
      }}
    >
      <div className="space-y-1.5">
        <Label>{t("seller.actions.reasonCustomerSee")}</Label>
        <Select value={reason} onValueChange={setReason}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{SELLER_CANCEL_REASONS.map((r) => <SelectItem key={r} value={r}>{CANCEL_REASON_LABEL[r]}</SelectItem>)}</SelectContent>
        </Select>
      </div>
    </ConfirmAction>
  );
}
