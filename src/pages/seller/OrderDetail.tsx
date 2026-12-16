import { Link, useParams } from "react-router-dom";
import { ArrowLeft, MapPin, User } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { ErrorState, EventTimeline, ListSkeleton, OrderProgress, ReturnBadge, StatusBadge } from "@/components/common";
import { sellerApi, settingsApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { fmtDate, fmtDay, money } from "@/lib/utils";
import { SellerActionButton, SellerCancelButton, NEXT_ACTION } from "./actions";

export default function SellerOrderDetail() {
  const { id = "" } = useParams();
  const { data: o, loading, error, refetch } = useQuery(() => sellerApi.order(id), [id]);
  const { data: settings } = useQuery(() => settingsApi.get(), []);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !o) return <ListSkeleton rows={5} />;
  const f = o.fulfillments[0];
  const commission = settings?.commissionRate ?? 0.1;
  return (
    <div className="space-y-5">
      <Link to="/seller/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Заказы</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Заказ {o.number}</h1>
          <p className="text-sm text-muted-foreground">Оформлен {fmtDate(o.createdAt, true)} · отправление {f.trackingNumber}</p>
        </div>
        <StatusBadge status={f.status} className="px-3 py-1 text-sm" />
      </div>

      <section className="rounded-xl border bg-background p-5">
        <OrderProgress status={f.status} />
        {NEXT_ACTION[f.status] ? (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <SellerActionButton fulfillmentId={f.id} status={f.status} size="lg" />
            <SellerCancelButton fulfillmentId={f.id} status={f.status} />
            <p className="w-full text-xs text-muted-foreground">Отправьте до {fmtDay(new Date(new Date(o.createdAt).getTime() + 2 * 86400000).toISOString())}, чтобы успеть к обещанной дате.</p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">
            {f.status === "shipped" && "В пути. Пункт выдачи подтвердит получение."}
            {f.status === "ready" && "В пункте выдачи, ждёт покупателя."}
            {f.status === "collected" && `Получен ${f.collectedAt ? fmtDate(f.collectedAt, true) : ""}. Продажа зачислена на баланс.`}
            {f.status === "cancelled" && `Отменён${o.cancelReason ? `: ${o.cancelReason}` : ""}.`}
          </p>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className="rounded-xl border bg-background">
            <h2 className="border-b px-5 py-3 font-semibold">Товары к отгрузке</h2>
            <ul className="divide-y">
              {f.items.map((i) => (
                <li key={i.id} className="flex gap-3 px-5 py-3">
                  <span className="h-16 w-14 shrink-0 overflow-hidden rounded-lg"><ProductImage src={i.image} alt="" /></span>
                  <div className="min-w-0 flex-1"><p className="line-clamp-1 font-medium">{i.title}</p><p className="text-xs text-muted-foreground">{i.variantLabel || "Стандарт"} · {i.qty} шт.</p></div>
                  <span className="font-medium tabular-nums">{money(i.unitPrice * i.qty)}</span>
                </li>
              ))}
            </ul>
            <div className="space-y-1 border-t px-5 py-3 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Ваша продажа</span><span className="font-semibold">{money(f.subtotal)}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>Комиссия маркетплейса {Math.round(commission * 100)}% (при получении)</span><span>−{money(f.subtotal * commission)}</span></div>
            </div>
          </section>
          {o.returns.length > 0 && (
            <section className="rounded-xl border bg-background p-5">
              <h2 className="mb-3 font-semibold">Возвраты</h2>
              {o.returns.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{r.number} · {r.reason} · {money(r.amount)}</span><ReturnBadge status={r.status} />
                </div>
              ))}
            </section>
          )}
          <section className="rounded-xl border bg-background p-5">
            <h2 className="mb-4 font-semibold">История</h2>
            <EventTimeline events={o.events} />
          </section>
        </div>
        <div className="space-y-5">
          <section className="rounded-xl border bg-background p-5 text-sm">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><User className="h-4 w-4" /> Покупатель</h2>
            <p className="font-medium">{o.customer.name}</p>
            <p className="text-muted-foreground">Контакты скрыты. Сообщения идут через Polka.</p>
          </section>
          <section className="rounded-xl border bg-background p-5 text-sm">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4" /> Отправить в пункт выдачи</h2>
            <p className="font-medium">{o.pickupPoint.name}</p>
            <p className="text-muted-foreground">{o.pickupPoint.address}</p>
            <p className="mt-2 text-muted-foreground">Покупателю обещана доставка {fmtDay(o.estimatedDelivery)}.</p>
          </section>
          {o.fulfillments.length === 1 && o.items.length !== f.items.length && <p className="text-xs text-muted-foreground">В заказе есть товары других продавцов, они отгружаются отдельно.</p>}
        </div>
      </div>
    </div>
  );
}
