import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, MapPin, Star, RotateCcw, CreditCard, Clock } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { ConfirmAction, ErrorState, EventTimeline, FieldError, ListSkeleton, OrderProgress, ReturnBadge, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ordersApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { RETURN_REASONS, RETURN_WINDOW_DAYS, STATUS_LABEL } from "@/lib/orderLogic";
import type { OrderItem } from "@/lib/db/schema";
import { cn, fmtDate, fmtDay, money, plural } from "@/lib/utils";

export default function OrderDetailPage() {
  const { id = "" } = useParams();
  const { data: o, loading, error, refetch } = useQuery(() => ordersApi.get(id), [id]);
  const [review, setReview] = useState<OrderItem | null>(null);
  const [ret, setRet] = useState<OrderItem | null>(null);
  const [cancelReason, setCancelReason] = useState("Передумал");

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !o) return <ListSkeleton rows={4} />;
  const cancellable = o.fulfillments.every((f) => ["placed", "confirmed", "packed", "cancelled"].includes(f.status)) && o.status !== "cancelled";
  const activeParcels = o.fulfillments.filter((f) => f.status !== "cancelled");

  return (
    <div className="space-y-5">
      <Link to="/account/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Все заказы</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Заказ {o.number}</h1>
          <p className="text-sm text-muted-foreground">Оформлен {fmtDate(o.createdAt, true)}</p>
        </div>
        <StatusBadge status={o.status} className="px-3 py-1 text-sm" />
      </div>

      {o.status === "ready" && (
        <div className="overflow-hidden rounded-2xl bg-primary text-white">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
            <div>
              <p className="text-sm text-white/80">Готов к выдаче: {o.pickupPoint.name}</p>
              <p className="mt-1 text-lg font-semibold">Назовите этот код на стойке</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-white/80"><Clock className="h-4 w-4" /> Хранится до {fmtDay(o.storageUntil!)}</p>
            </div>
            <div className="rounded-xl bg-white px-5 py-3 text-center text-ink">
              <p className="text-xs font-medium text-muted-foreground">Код получения</p>
              <p className="font-mono text-4xl font-bold tracking-[0.25em] md:text-5xl" aria-label={`Код получения ${o.pickupCode.split("").join(" ")}`}>{o.pickupCode}</p>
            </div>
          </div>
        </div>
      )}

      <section className="rounded-2xl border p-5">
        <OrderProgress status={o.status} />
        {!["ready", "collected", "cancelled", "refunded", "return_requested", "return_accepted", "return_rejected"].includes(o.status) && (
          <p className="mt-3 text-sm text-muted-foreground">Ожидается в пункте выдачи к <b className="text-foreground">{fmtDay(o.estimatedDelivery)}</b>. Код получения появится здесь, когда посылка прибудет.</p>
        )}
        {o.status === "cancelled" && o.cancelReason && <p className="mt-2 text-sm text-muted-foreground">Причина: {o.cancelReason}. {o.payment.refundedAmount > 0 && `Возвращено ${money(o.payment.refundedAmount)}.`}</p>}
      </section>

      {o.fulfillments.map((f) => (
        <section key={f.id} className="rounded-2xl border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
            <div>
              <p className="font-semibold">{o.fulfillments.length > 1 ? `Посылка от ${f.sellerName}` : `Продавец ${f.sellerName}`}</p>
              <p className="text-xs text-muted-foreground">Трек-номер {f.trackingNumber}</p>
            </div>
            <Badge tone={f.status === "cancelled" ? "neutral" : f.status === "collected" ? "success" : f.status === "ready" ? "brand" : "info"} dot>{STATUS_LABEL[f.status]}</Badge>
          </div>
          <ul className="divide-y">
            {f.items.map((i) => {
              const r = o.returns.find((x) => x.orderItemId === i.id && x.status !== "rejected") ?? o.returns.find((x) => x.orderItemId === i.id);
              const inWindow = f.collectedAt && Date.now() - new Date(f.collectedAt).getTime() < RETURN_WINDOW_DAYS * 86400000;
              return (
                <li key={i.id} className="flex gap-3 px-5 py-4">
                  <Link to={`/product/${i.productId}`} className="h-20 w-16 shrink-0 overflow-hidden rounded-lg"><ProductImage src={i.image} alt={i.title} /></Link>
                  <div className="min-w-0 flex-1">
                    <Link to={`/product/${i.productId}`} className="line-clamp-2 text-sm font-medium hover:text-primary">{i.title}</Link>
                    <p className="text-xs text-muted-foreground">{[i.variantLabel, `${i.qty} шт.`].filter(Boolean).join(" · ")}</p>
                    <p className="mt-1 text-sm font-semibold">{money(i.unitPrice * i.qty)}</p>
                    {f.status === "collected" && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {i.reviewed ? <Badge tone="success"><Star className="h-3 w-3 fill-current" /> Отзыв оставлен</Badge> : <Button size="sm" onClick={() => setReview(i)}><Star /> Оставить отзыв</Button>}
                        {r ? <span className="flex items-center gap-1.5 text-xs">Возврат {r.number}: <ReturnBadge status={r.status} /></span> : inWindow ? <Button size="sm" variant="outline" onClick={() => setRet(i)}><RotateCcw /> Вернуть</Button> : null}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <div className="grid gap-5 md:grid-cols-2">
        <section className="rounded-2xl border p-5">
          <h2 className="mb-4 font-semibold">История заказа</h2>
          <EventTimeline events={o.events} />
        </section>
        <div className="space-y-5">
          <section className="rounded-2xl border p-5 text-sm">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4 text-primary" /> Пункт выдачи</h2>
            <p className="font-medium">{o.pickupPoint.name}</p>
            <p className="text-muted-foreground">{o.pickupPoint.address} · {o.pickupPoint.hours}</p>
            {activeParcels.length > 1 && <p className="mt-2 text-muted-foreground">{activeParcels.filter((f) => ["ready", "collected"].includes(f.status)).length} из {activeParcels.length} посылок в пункте</p>}
          </section>
          <section className="rounded-2xl border p-5 text-sm">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><CreditCard className="h-4 w-4 text-primary" /> Оплата</h2>
            <div className="space-y-1.5">
              <div className="flex justify-between"><span className="text-muted-foreground">Товары</span><span>{money(o.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Скидка</span><span className="text-sale">−{money(o.discount)}</span></div>
              <div className="flex justify-between font-semibold"><span>Оплачено</span><span>{money(o.total)}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>Способ</span><span>{o.payment.methodLabel}</span></div>
              {o.payment.refundedAmount > 0 && <div className="flex justify-between text-success"><span>Возвращено</span><span>{money(o.payment.refundedAmount)}</span></div>}
            </div>
          </section>
          {cancellable && (
            <ConfirmAction
              trigger={<Button variant="outline" className="w-full text-destructive hover:text-destructive">Отменить заказ</Button>}
              title="Отменить заказ?"
              description="Зарезервированные товары вернутся в продажу, а вся сумма вернётся на ваш способ оплаты."
              confirmLabel="Отменить заказ"
              destructive
              onConfirm={async () => {
                try { await ordersApi.cancel(o.id, cancelReason); toast.success("Заказ отменён, деньги возвращены"); } catch (e) { toast.error((e as Error).message); }
              }}
            >
              <div className="space-y-1.5">
                <Label>Причина</Label>
                <Select value={cancelReason} onValueChange={setCancelReason}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{["Передумал", "Нашёл дешевле", "Заказал по ошибке", "Слишком долгая доставка"].map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </ConfirmAction>
          )}
        </div>
      </div>

      <ReviewDialog item={review} onClose={() => setReview(null)} />
      <ReturnDialog item={ret} onClose={() => setRet(null)} />
    </div>
  );
}

function ReviewDialog({ item, onClose }: { item: OrderItem | null; onClose: () => void }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const [err, setErr] = useState<{ rating?: string; text?: string }>({});
  const [saving, setSaving] = useState(false);
  const close = () => { onClose(); setRating(0); setText(""); setErr({}); };
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Оцените покупку</DialogTitle>
          <DialogDescription>{item?.title}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const v: typeof err = {};
            if (!rating) v.rating = "Поставьте оценку";
            if (text.trim().length < 10) v.text = "Напишите не меньше 10 символов";
            setErr(v);
            if (Object.keys(v).length || !item) return;
            setSaving(true);
            try { await ordersApi.addReview({ orderItemId: item.id, rating, text }); toast.success("Спасибо! Отзыв опубликован"); close(); } catch (er) { toast.error((er as Error).message); } finally { setSaving(false); }
          }}
        >
          <div>
            <div className="flex gap-1" role="radiogroup" aria-label="Оценка" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={plural(n, "звезда", "звезды", "звёзд")} onMouseEnter={() => setHover(n)} onClick={() => setRating(n)} className="rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Star className={cn("h-9 w-9", n <= (hover || rating) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
                </button>
              ))}
            </div>
            <FieldError>{err.rating}</FieldError>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt">Ваш отзыв</Label>
            <Textarea id="rt" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Что понравилось? Как качество и посадка?" aria-invalid={!!err.text} />
            <FieldError>{err.text}</FieldError>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={close}>Отмена</Button><Button type="submit" loading={saving}>Опубликовать отзыв</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReturnDialog({ item, onClose }: { item: OrderItem | null; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [qty, setQty] = useState(1);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const close = () => { onClose(); setReason(""); setComment(""); setErr(""); setQty(1); };
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Оформить возврат</DialogTitle>
          <DialogDescription>{item?.title}. Принесите товар в пункт выдачи: оператор проверит его и оформит возврат денег.</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reason) return setErr("Выберите причину");
            if (!item) return;
            setSaving(true);
            try { const r = await ordersApi.requestReturn({ orderItemId: item.id, qty, reason, comment }); toast.success(`Заявка на возврат ${r.number} оформлена`); close(); } catch (er) { toast.error((er as Error).message); } finally { setSaving(false); }
          }}
        >
          <div className="space-y-1.5">
            <Label>Причина</Label>
            <Select value={reason} onValueChange={(v) => { setReason(v); setErr(""); }}>
              <SelectTrigger aria-invalid={!!err}><SelectValue placeholder="Выберите причину" /></SelectTrigger>
              <SelectContent>{RETURN_REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
            </Select>
            <FieldError>{err}</FieldError>
          </div>
          {item && item.qty > 1 && (
            <div className="space-y-1.5">
              <Label>Количество</Label>
              <Select value={String(qty)} onValueChange={(v) => setQty(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Array.from({ length: item.qty }, (_, i) => <SelectItem key={i} value={String(i + 1)}>{i + 1}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="rc">Комментарий (необязательно)</Label>
            <Textarea id="rc" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Опишите проблему" />
          </div>
          {item && <p className="rounded-lg bg-muted px-3 py-2 text-sm">Сумма возврата: <b>{money(item.unitPrice * qty)}</b> на исходный способ оплаты.</p>}
          <DialogFooter><Button type="button" variant="outline" onClick={close}>Отмена</Button><Button type="submit" loading={saving}>Отправить заявку</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
