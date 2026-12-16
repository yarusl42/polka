import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, MapPin, Star, RotateCcw, CreditCard, Clock, Gavel, LifeBuoy, MessageCircle } from "lucide-react";
import { ContactStoreDialog, DisputeDialog, SupportDialog } from "@/components/messages/Dialogs";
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
import { CANCEL_REASON_LABEL, CUSTOMER_CANCEL_REASONS, RETURN_REASONS, RETURN_REASON_LABEL, RETURN_WINDOW_DAYS, STATUS_LABEL } from "@/lib/orderLogic";
import type { OrderItem } from "@/lib/types";
import { cn, fmtDate, fmtDay, money } from "@/lib/utils";
import { reasonText } from "@/lib/messages";
import { todayHours } from "@/lib/hours";
import { t } from "@/i18n";

export default function OrderDetailPage() {
  const { id = "" } = useParams();
  const { data: o, loading, error, refetch } = useQuery(() => ordersApi.get(id), [id]);
  const [review, setReview] = useState<OrderItem | null>(null);
  const [ret, setRet] = useState<OrderItem | null>(null);
  const [cancelReason, setCancelReason] = useState<string>("changed_mind");
  const [help, setHelp] = useState<{ kind: "store"; sellerId: string; name: string } | { kind: "dispute" | "support" } | null>(null);

  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (loading || !o) return <ListSkeleton rows={4} />;
  const cancellable = o.fulfillments.every((f) => ["placed", "confirmed", "packed", "cancelled"].includes(f.status)) && o.status !== "cancelled";
  const activeParcels = o.fulfillments.filter((f) => f.status !== "cancelled");
  const activeStores = [...new Map((activeParcels.length ? activeParcels : o.fulfillments).map((f) => [f.sellerId, { id: f.sellerId, name: f.sellerName }])).values()];

  return (
    <div className="space-y-5">
      <Link to="/account/orders" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4 rtl:-scale-x-100" /> {" "}{t("customer.orderDetail.allOrders")}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t("customer.orderDetail.order", { number: o.number })}</h1>
          <p className="text-sm text-muted-foreground">{t("customer.orderDetail.placed", { createdAt: fmtDate(o.createdAt, true) })}</p>
        </div>
        <StatusBadge status={o.status} className="px-3 py-1 text-sm" />
      </div>

      {o.status === "ready" && (
        <div className="overflow-hidden rounded-2xl bg-primary text-white">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
            <div>
              <p className="text-sm text-white/80">{t("customer.orderDetail.readyPickup", { name: o.pickupPoint.name })}</p>
              <p className="mt-1 text-lg font-semibold">{t("customer.orderDetail.giveCodeCounter")}</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-white/80"><Clock className="h-4 w-4" /> {" "}{t("customer.orderDetail.storedUntil", { storageUntil: fmtDay(o.storageUntil!) })}</p>
            </div>
            <div className="rounded-xl bg-white px-5 py-3 text-center text-ink">
              <p className="text-xs font-medium text-muted-foreground">{t("customer.orderDetail.pickupCode")}</p>
              <p className="font-mono text-4xl font-bold tracking-[0.25em] md:text-5xl" aria-label={t("customer.orderDetail.pickupCode2", { join: o.pickupCode.split("").join(" ") })}>{o.pickupCode}</p>
            </div>
          </div>
        </div>
      )}

      <section className="rounded-2xl border p-5">
        <OrderProgress status={o.status} />
        {!["ready", "collected", "cancelled", "refunded", "return_requested", "return_accepted", "return_rejected"].includes(o.status) && (
          <p className="mt-3 text-sm text-muted-foreground">{t("customer.orderDetail.expectedPickupPoint")}{" "}<b className="text-foreground">{fmtDay(o.estimatedDelivery)}</b>{t("customer.orderDetail.pickupCodeAppearHere")}</p>
        )}
        {o.status === "cancelled" && o.cancelReason && <p className="mt-2 text-sm text-muted-foreground">{t("customer.orderDetail.reason", { reasonText: reasonText(o.cancelReason), value: o.payment.refundedAmount > 0 && t("customer.orderDetail.refunded", { refundedAmount: money(o.payment.refundedAmount) }) })}</p>}
      </section>

      {o.fulfillments.map((f) => (
        <section key={f.id} className="rounded-2xl border">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
            <div>
              <p className="font-semibold">{o.fulfillments.length > 1 ? t("customer.orderDetail.parcel", { sellerName: f.sellerName }) : t("customer.orderDetail.seller", { sellerName: f.sellerName })}</p>
              <p className="text-xs text-muted-foreground">{t("customer.orderDetail.trackingNumber", { trackingNumber: f.trackingNumber })}</p>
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
                    <p className="text-xs text-muted-foreground">{[i.variantLabel, t("customer.orderDetail.pcs", { qty: i.qty })].filter(Boolean).join(" · ")}</p>
                    <p className="mt-1 text-sm font-semibold">{money(i.unitPrice * i.qty)}</p>
                    {f.status === "collected" && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {i.reviewed ? <Badge tone="success"><Star className="h-3 w-3 fill-current" /> {" "}{t("customer.orderDetail.reviewPosted")}</Badge> : <Button size="sm" onClick={() => setReview(i)}><Star /> {" "}{t("customer.orderDetail.writeReview")}</Button>}
                        {r ? <span className="flex items-center gap-1.5 text-xs">{t("customer.orderDetail.return", { number: r.number })}{" "}<ReturnBadge status={r.status} /></span> : inWindow ? <Button size="sm" variant="outline" onClick={() => setRet(i)}><RotateCcw /> {" "}{t("customer.orderDetail.return2")}</Button> : null}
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
          <h2 className="mb-4 font-semibold">{t("customer.orderDetail.orderHistory")}</h2>
          <EventTimeline events={o.events} />
        </section>
        <div className="space-y-5">
          <section className="rounded-2xl border p-5 text-sm">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4 text-primary" /> {" "}{t("customer.orderDetail.pickupPoint")}</h2>
            <p className="font-medium">{o.pickupPoint.name}</p>
            <p className="text-muted-foreground">{o.pickupPoint.city}, {o.pickupPoint.address}</p>
            <p className="text-muted-foreground">{todayHours(o.pickupPoint.hours) ? t("customer.orderDetail.today", { todayHours: todayHours(o.pickupPoint.hours) }) : t("customer.orderDetail.closedToday")}{o.pickupPoint.phone ? ` · ${o.pickupPoint.phone}` : ""}</p>
            {activeParcels.length > 1 && <p className="mt-2 text-muted-foreground">{t("customer.orderDetail.parcelsPoint", { length: activeParcels.filter((f) => ["ready", "collected"].includes(f.status)).length, length2: activeParcels.length })}</p>}
          </section>
          <section className="rounded-2xl border p-5 text-sm">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><CreditCard className="h-4 w-4 text-primary" /> {" "}{t("customer.orderDetail.payment")}</h2>
            <div className="space-y-1.5">
              <div className="flex justify-between"><span className="text-muted-foreground">{t("customer.orderDetail.products")}</span><span>{money(o.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">{t("customer.orderDetail.discount")}</span><span className="text-sale">−{money(o.discount)}</span></div>
              <div className="flex justify-between font-semibold"><span>{t("customer.orderDetail.paid")}</span><span>{money(o.total)}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>{t("customer.orderDetail.method")}</span><span>{o.payment.methodLabel}</span></div>
              {o.payment.refundedAmount > 0 && <div className="flex justify-between text-success"><span>{t("customer.orderDetail.refunded2")}</span><span>{money(o.payment.refundedAmount)}</span></div>}
            </div>
          </section>
          <section className="rounded-2xl border p-5 text-sm">
            <h2 className="mb-1 font-semibold">{t("msg.problemWithOrder")}</h2>
            <p className="mb-3 text-muted-foreground">{t("msg.problemWithOrderHint")}</p>
            <div className="flex flex-col gap-2">
              {activeStores.map((st) => (
                <Button key={st.id} variant="outline" onClick={() => setHelp({ kind: "store", sellerId: st.id, name: st.name })}>
                  <MessageCircle /> {activeStores.length > 1 ? t("msg.contactStoreNamed", { store: st.name }) : t("msg.contactStore")}
                </Button>
              ))}
              {o.status !== "cancelled" && <Button variant="outline" onClick={() => setHelp({ kind: "dispute" })}><Gavel /> {t("msg.openDispute")}</Button>}
              <Button variant="ghost" onClick={() => setHelp({ kind: "support" })}><LifeBuoy /> {t("msg.writeSupport")}</Button>
            </div>
          </section>
          {cancellable && (
            <ConfirmAction
              trigger={<Button variant="outline" className="w-full text-destructive hover:text-destructive">{t("customer.orderDetail.cancelOrder")}</Button>}
              title={t("customer.orderDetail.cancelOrder2")}
              description={t("customer.orderDetail.reservedItemsGoBack")}
              confirmLabel={t("customer.orderDetail.cancelOrder")}
              destructive
              onConfirm={async () => {
                try { await ordersApi.cancel(o.id, cancelReason); toast.success(t("customer.orderDetail.orderCancelledMoneyRefunded")); } catch (e) { toast.error((e as Error).message); }
              }}
            >
              <div className="space-y-1.5">
                <Label>{t("customer.orderDetail.reason2")}</Label>
                <Select value={cancelReason} onValueChange={setCancelReason}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CUSTOMER_CANCEL_REASONS.map((r) => <SelectItem key={r} value={r}>{CANCEL_REASON_LABEL[r]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </ConfirmAction>
          )}
        </div>
      </div>

      {help?.kind === "store" && <ContactStoreDialog open onOpenChange={(v) => !v && setHelp(null)} sellerId={help.sellerId} storeName={help.name} orderId={o.id} />}
      {help?.kind === "dispute" && <DisputeDialog open onOpenChange={(v) => !v && setHelp(null)} orderId={o.id} stores={activeStores} />}
      {help?.kind === "support" && <SupportDialog open onOpenChange={(v) => !v && setHelp(null)} orderId={o.id} defaultSubject={t("msg.order", { number: o.number })} />}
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
          <DialogTitle>{t("customer.orderDetail.ratePurchase")}</DialogTitle>
          <DialogDescription>{item?.title}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const v: typeof err = {};
            if (!rating) v.rating = t("customer.orderDetail.chooseRating");
            if (text.trim().length < 10) v.text = t("customer.orderDetail.writeLeast10Characters");
            setErr(v);
            if (Object.keys(v).length || !item) return;
            setSaving(true);
            try { await ordersApi.addReview({ orderItemId: item.id, rating, text }); toast.success(t("customer.orderDetail.thankReviewPublished")); close(); } catch (er) { toast.error((er as Error).message); } finally { setSaving(false); }
          }}
        >
          <div>
            <div className="flex gap-1" role="radiogroup" aria-label={t("customer.orderDetail.rating")} onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={t("customer.orderDetail.other", { count: n })} onMouseEnter={() => setHover(n)} onClick={() => setRating(n)} className="rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Star className={cn("h-9 w-9", n <= (hover || rating) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
                </button>
              ))}
            </div>
            <FieldError>{err.rating}</FieldError>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt">{t("customer.orderDetail.review")}</Label>
            <Textarea id="rt" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("customer.orderDetail.whatDidLikeHow")} aria-invalid={!!err.text} />
            <FieldError>{err.text}</FieldError>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={close}>{t("customer.orderDetail.cancel")}</Button><Button type="submit" loading={saving}>{t("customer.orderDetail.publishReview")}</Button></DialogFooter>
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
          <DialogTitle>{t("customer.orderDetail.requestReturn")}</DialogTitle>
          <DialogDescription>{t("customer.orderDetail.bringItemPickupPoint", { title: item?.title })}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reason) return setErr(t("customer.orderDetail.chooseReason"));
            if (!item) return;
            setSaving(true);
            try { const r = await ordersApi.requestReturn({ orderItemId: item.id, qty, reason, comment }); toast.success(t("customer.orderDetail.returnRequestSubmitted", { number: r.number })); close(); } catch (er) { toast.error((er as Error).message); } finally { setSaving(false); }
          }}
        >
          <div className="space-y-1.5">
            <Label>{t("customer.orderDetail.reason2")}</Label>
            <Select value={reason} onValueChange={(v) => { setReason(v); setErr(""); }}>
              <SelectTrigger aria-invalid={!!err}><SelectValue placeholder={t("customer.orderDetail.chooseReason")} /></SelectTrigger>
              <SelectContent>{RETURN_REASONS.map((r) => <SelectItem key={r} value={r}>{RETURN_REASON_LABEL[r]}</SelectItem>)}</SelectContent>
            </Select>
            <FieldError>{err}</FieldError>
          </div>
          {item && item.qty > 1 && (
            <div className="space-y-1.5">
              <Label>{t("customer.orderDetail.quantity")}</Label>
              <Select value={String(qty)} onValueChange={(v) => setQty(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Array.from({ length: item.qty }, (_, i) => <SelectItem key={i} value={String(i + 1)}>{i + 1}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="rc">{t("customer.orderDetail.commentOptional")}</Label>
            <Textarea id="rc" value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t("customer.orderDetail.describeProblem")} />
          </div>
          {item && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{t("customer.orderDetail.refundAmount")}{" "}<b>{money(item.unitPrice * qty)}</b> {" "}{t("customer.orderDetail.originalPaymentMethod")}</p>}
          <DialogFooter><Button type="button" variant="outline" onClick={close}>{t("customer.orderDetail.cancel")}</Button><Button type="submit" loading={saving}>{t("customer.orderDetail.submitRequest")}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
