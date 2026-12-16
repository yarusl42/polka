import { Bell, CheckCheck, Wallet, PackageCheck, PackageOpen, RotateCcw, ShoppingBag, Truck, TriangleAlert, Info } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { notificationsApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, relTime } from "@/lib/utils";
import { notificationText } from "@/lib/messages";
import { useState } from "react";
import { t } from "@/i18n";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  order_new: ShoppingBag, order_confirmed: PackageCheck, order_packed: PackageOpen, order_shipped: Truck, parcel_incoming: Truck, order_ready: PackageCheck,
  order_collected: CheckCheck, order_completed: CheckCheck, order_cancelled_by_customer: RotateCcw, order_cancelled_by_seller: RotateCcw,
  low_stock: TriangleAlert, out_of_stock: TriangleAlert, payout_sent: Wallet, welcome: Info, store_activated: CheckCheck, point_activated: CheckCheck, operator_joined: Info,
};

export function NotificationBell({ className, dark }: { className?: string; dark?: boolean }) {
  const { data } = useQuery(() => notificationsApi.list(), []);
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const unread = data?.unread ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className={cn("relative", dark && "text-white hover:bg-white/10 hover:text-white", className)} aria-label={t("app.notificationBell.notifications", { value: unread ? t("app.notificationBell.unread", { unread }) : "" })}>
          <Bell className="!size-5" />
          {unread > 0 && (
            <span className="absolute end-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white ring-2 ring-background">{unread > 9 ? "9+" : unread}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="font-semibold">{t("app.notificationBell.notifications2")}</p>
          {unread > 0 && (
            <button className="text-xs font-medium text-primary hover:underline" onClick={() => notificationsApi.markAllRead()}>
              {t("app.notificationBell.markAllRead")}</button>
          )}
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {!data?.items.length && <p className="px-4 py-10 text-center text-sm text-muted-foreground">{t("app.notificationBell.noNotificationsYet")}</p>}
          {data?.items.map((n) => {
            const Icon = ICONS[n.type] ?? (n.type.startsWith("return_") ? RotateCcw : Info);
            return (
              <button
                key={n.id}
                className={cn("flex w-full gap-3 border-b px-4 py-3 text-start last:border-0 hover:bg-muted/60", !n.read && "bg-primary/[0.04]")}
                onClick={() => {
                  if (!n.read) notificationsApi.markRead(n.id);
                  setOpen(false);
                  if (n.link) nav(n.link);
                }}
              >
                <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", (n.type === "low_stock" || n.type === "out_of_stock") ? "bg-amber-50 text-amber-700" : "bg-muted text-foreground")}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2">
                    <span className={cn("text-sm", !n.read ? "font-semibold" : "font-medium")}>{notificationText(n).title}</span>
                    {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label={t("app.notificationBell.unread2")} />}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{notificationText(n).body}</span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">{relTime(n.createdAt)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
