import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CreditCard, Lock, MapPin, CheckCircle2, Plus } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { EmptyState, ErrorState, FieldError, ListSkeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cartApi, catalogApi, ordersApi, profileApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "@/components/app/session";
import { addDays, cn, fmtDay, money, sleep } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { todayHours } from "@/lib/hours";
import { t } from "@/i18n";
import { displayCurrency } from "@/lib/currency";

interface Line { key: string; productId: string; variantId: string; title: string; image: string; variantLabel: string; qty: number; price: number; originalPrice: number; sellerName: string }

export default function CheckoutPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { user } = useSession();
  const lineIds = (params.get("lines") ?? "").split(",").filter(Boolean);
  const buy = params.get("buy");
  const { data: cart, loading: l1, error: e1 } = useQuery(() => cartApi.get(), []);
  const { data: buyProduct, loading: l2 } = useQuery(() => (buy ? catalogApi.product(buy.split(":")[0]) : Promise.resolve(null)), [buy]);
  const { data: points } = useQuery(() => catalogApi.pickupPoints(), []);
  const { data: methods } = useQuery(() => profileApi.paymentMethods(), []);
  const [pp, setPp] = useState<string>("");
  const [pm, setPm] = useState<string>("");
  const [card, setCard] = useState({ number: "", name: "", expiry: "", cvc: "" });
  const [saveCard, setSaveCard] = useState(true);
  const [cardErr, setCardErr] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<"idle" | "paying" | "done">("idle");

  useEffect(() => {
    if (!points?.length || points.some((p) => p.id === pp)) return;
    const preferred = [user?.defaultPickupPointId, ...(user?.savedPickupPointIds ?? [])].find((id) => points.some((p) => p.id === id));
    setPp(preferred ?? points[0].id);
  }, [user, pp, points]);
  useEffect(() => {
    if (!pm && methods?.length) setPm((methods.find((m) => m.isDefault) ?? methods[0]).id);
  }, [methods, pm]);

  const lines: Line[] = useMemo(() => {
    if (buy && buyProduct) {
      const [, vid, q] = buy.split(":");
      const v = buyProduct.variants.find((x) => x.id === vid);
      if (!v) return [];
      return [{ key: "buy", productId: buyProduct.id, variantId: v.id, title: buyProduct.title, image: buyProduct.product.images[0].replace(/^art:([a-z]+):#[0-9A-Fa-f]{6}/, v.colorHex ? `art:$1:${v.colorHex}` : "$&"), variantLabel: Object.values(v.options).join(" · "), qty: Number(q) || 1, price: v.price, originalPrice: v.originalPrice, sellerName: buyProduct.seller.name }];
    }
    return (cart ?? []).filter((l) => lineIds.includes(l.id)).map((l) => ({ key: l.id, productId: l.productId, variantId: l.variantId, title: l.title, image: l.image, variantLabel: l.variantLabel, qty: l.qty, price: l.price, originalPrice: l.originalPrice, sellerName: l.sellerName }));
  }, [cart, buy, buyProduct, lineIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  if (e1) return <div className="container py-8"><ErrorState error={e1} /></div>;
  if (l1 || l2 || !points) return <div className="container py-8"><ListSkeleton rows={5} /></div>;
  if (!points.length)
    return <div className="container py-10"><EmptyState icon={MapPin} title={t("customer.checkout.noPickupPointsYet")} description={t("customer.checkout.soonFirstPickupPoint")} action={<Button asChild variant="outline"><Link to="/pickup/onboarding">{t("customer.checkout.openPickupPoint")}</Link></Button>} /></div>;
  if (!lines.length && stage === "idle")
    return <div className="container py-10"><EmptyState title={t("customer.checkout.nothingCheckOut")} description={t("customer.checkout.didNotSelectAnything")} action={<Button asChild><Link to="/cart">{t("customer.checkout.backCart")}</Link></Button>} /></div>;

  const sellers = new Set(lines.map((l) => l.sellerName));
  const original = lines.reduce((a, l) => a + l.originalPrice * l.qty, 0);
  const total = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const point = points.find((p) => p.id === pp);
  const sortedPoints = [...points].sort((a, b) => Number(user?.savedPickupPointIds.includes(b.id)) - Number(user?.savedPickupPointIds.includes(a.id)));

  function validateCard() {
    const e: Record<string, string> = {};
    const digits = card.number.replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19) e.number = t("customer.checkout.enterCardNumber13");
    if (!card.name.trim()) e.name = t("customer.checkout.enterCardholderName");
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry)) e.expiry = t("customer.checkout.formatMmYy");
    if (!/^\d{3,4}$/.test(card.cvc)) e.cvc = t("customer.checkout.n34Digits");
    setCardErr(e);
    return !Object.keys(e).length;
  }

  async function placeOrder() {
    if (!point) return toast.error(t("customer.checkout.choosePickupPoint"));
    if (pm === "new" && !validateCard()) return;
    if (!pm) return toast.error(t("customer.checkout.choosePaymentMethod"));
    setStage("paying");
    try {
      let payment: { paymentMethodId?: string; newCard?: typeof card } = pm === "new" ? { newCard: card } : { paymentMethodId: pm };
      if (pm === "new" && saveCard) {
        const saved = await profileApi.addCard({ number: card.number, name: card.name, expiry: card.expiry });
        payment = { paymentMethodId: saved.id };
        setPm(saved.id);
      }
      const target = buy ? { buyNow: { productId: lines[0].productId, variantId: lines[0].variantId, qty: lines[0].qty } } : { lineIds: lines.map((l) => l.key) };
      const res = await ordersApi.checkout({ ...target, pickupPointId: point.id, ...payment });
      setStage("done");
      await sleep(900);
      nav(`/order-success/${res.id}`, { replace: true });
    } catch (e) {
      setStage("idle");
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="container py-6">
      <h1 className="text-2xl font-bold text-ink md:text-3xl">{t("customer.checkout.checkout")}</h1>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <section className="rounded-2xl border p-5">
            <h2 className="flex items-center gap-2 font-semibold"><MapPin className="h-5 w-5 text-primary" /> {" "}{t("customer.checkout.pickupPoint")}</h2>
            <div className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t("customer.checkout.pickupPoint")}>
              {sortedPoints.map((p) => {
                const est = addDays(new Date(), p.deliveryDays + 1).toISOString();
                const active = pp === p.id;
                return (
                  <button key={p.id} role="radio" aria-checked={active} onClick={() => setPp(p.id)} className={cn("rounded-xl border-2 p-4 text-start transition-colors", active ? "border-primary bg-primary/[0.03]" : "hover:border-foreground/30")}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium">{p.name}</p>
                      {user?.defaultPickupPointId === p.id && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{t("customer.checkout.main")}</span>}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{p.city}, {p.address} · {todayHours(p.hours) ? t("customer.checkout.today", { todayHours: todayHours(p.hours) }) : t("customer.checkout.closedToday")}</p>
                    <p className="mt-2 text-sm font-medium text-success">{t("customer.checkout.freeDelivery", { est: fmtDay(est) })}</p>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border p-5">
            <h2 className="flex items-center gap-2 font-semibold"><CreditCard className="h-5 w-5 text-primary" /> {" "}{t("customer.checkout.paymentMethod")}</h2>
            <div className="mt-4 grid gap-2" role="radiogroup" aria-label={t("customer.checkout.paymentMethod")}>
              {methods?.map((m) => (
                <button key={m.id} role="radio" aria-checked={pm === m.id} onClick={() => setPm(m.id)} className={cn("flex items-center gap-3 rounded-xl border-2 p-3 text-start", pm === m.id ? "border-primary bg-primary/[0.03]" : "hover:border-foreground/30")}>
                  <span className="flex h-9 w-12 items-center justify-center rounded-md bg-muted"><CreditCard className="h-5 w-5" /></span>
                  <span className="flex-1 text-sm font-medium">{m.label}</span>
                  {m.isDefault && <span className="text-xs text-muted-foreground">{t("customer.checkout.main")}</span>}
                </button>
              ))}
              <button role="radio" aria-checked={pm === "new"} onClick={() => setPm("new")} className={cn("flex items-center gap-3 rounded-xl border-2 p-3 text-start", pm === "new" ? "border-primary bg-primary/[0.03]" : "hover:border-foreground/30")}>
                <span className="flex h-9 w-12 items-center justify-center rounded-md bg-muted"><Plus className="h-5 w-5" /></span>
                <span className="text-sm font-medium">{t("customer.checkout.newCard")}</span>
              </button>
            </div>
            {pm === "new" && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2 space-y-1.5"><Label htmlFor="cn">{t("customer.checkout.cardNumber")}</Label><Input id="cn" inputMode="numeric" placeholder="4242 4242 4242 4242" value={card.number} aria-invalid={!!cardErr.number} onChange={(e) => setCard({ ...card, number: e.target.value.replace(/[^\d ]/g, "").slice(0, 23) })} /><FieldError>{cardErr.number}</FieldError></div>
                <div className="sm:col-span-2 space-y-1.5"><Label htmlFor="nm">{t("customer.checkout.cardholderName")}</Label><Input id="nm" value={card.name} aria-invalid={!!cardErr.name} onChange={(e) => setCard({ ...card, name: e.target.value })} /><FieldError>{cardErr.name}</FieldError></div>
                <div className="space-y-1.5"><Label htmlFor="ex">{t("customer.checkout.expiryDate")}</Label><Input id="ex" placeholder={t("customer.checkout.mmYy")} value={card.expiry} aria-invalid={!!cardErr.expiry} onChange={(e) => { let v = e.target.value.replace(/[^\d]/g, "").slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + "/" + v.slice(2); setCard({ ...card, expiry: v }); }} /><FieldError>{cardErr.expiry}</FieldError></div>
                <div className="space-y-1.5"><Label htmlFor="cv">CVC</Label><Input id="cv" inputMode="numeric" value={card.cvc} aria-invalid={!!cardErr.cvc} onChange={(e) => setCard({ ...card, cvc: e.target.value.replace(/\D/g, "").slice(0, 4) })} /><FieldError>{cardErr.cvc}</FieldError></div>
                <label className="sm:col-span-2 flex items-center gap-2 text-sm"><Checkbox checked={saveCard} onCheckedChange={(v) => setSaveCard(!!v)} /> {" "}{t("customer.checkout.saveCardFuturePurchases")}</label>
                <p className="sm:col-span-2 text-xs text-muted-foreground">{t("customer.checkout.weOnlyStoreLast")}</p>
              </div>
            )}
          </section>

          <section className="rounded-2xl border p-5">
            <h2 className="font-semibold">{t("customer.checkout.items", { value: sellers.size > 1 ? t("customer.checkout.otherShippedSeparately", { size: sellers.size }) : t("customer.checkout.seller", { value: [...sellers][0] }) })}</h2>
            <ul className="mt-4 divide-y">
              {lines.map((l) => (
                <li key={l.key} className="flex gap-3 py-3">
                  <span className="h-16 w-14 shrink-0 overflow-hidden rounded-lg"><ProductImage src={l.image} alt="" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm font-medium">{l.title}</p>
                    <p className="text-xs text-muted-foreground">{[l.variantLabel, l.sellerName].filter(Boolean).join(" · ")}</p>
                    <p className="text-xs text-muted-foreground">{t("customer.checkout.pcs", { qty: l.qty })}</p>
                  </div>
                  <span className="text-sm font-semibold">{money(l.price * l.qty)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside>
          <div className="sticky top-32 space-y-4 rounded-2xl border p-5">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">{t("customer.checkout.products")}</span><span>{money(original)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">{t("customer.checkout.discount")}</span><span className="text-sale">−{money(original - total)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">{t("customer.checkout.delivery")}</span><span className="text-success">{t("customer.checkout.free")}</span></div>
              {point && <div className="flex justify-between"><span className="text-muted-foreground">{t("customer.checkout.expectedDelivery")}</span><span>{fmtDay(addDays(new Date(), point.deliveryDays + 1).toISOString())}</span></div>}
            </div>
            <div className="flex items-end justify-between border-t pt-3"><span className="font-semibold">{t("customer.checkout.pay")}</span><span className="text-2xl font-bold text-ink">{money(total)}</span></div>
            <Button size="lg" className="w-full" onClick={placeOrder} disabled={stage !== "idle"}><Lock /> {" "}{t("customer.checkout.pay2", { total: money(total, { currency: "ILS" }) })}</Button>
            {displayCurrency() !== "ILS" && <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">{t("customer.checkout.chargedInShekels", { total: money(total, { currency: "ILS" }) })}</p>}
            <p className="text-center text-xs text-muted-foreground">{t("customer.checkout.clickingPayAgreeMarketplace")}</p>
          </div>
        </aside>
      </div>

      <Dialog open={stage !== "idle"}>
        <DialogContent className="max-w-sm text-center [&>button]:hidden" onInteractOutside={(e) => e.preventDefault()}>
          <DialogTitle className="sr-only">{t("customer.checkout.payment")}</DialogTitle>
          {stage === "paying" ? (
            <div className="flex flex-col items-center gap-4 py-6">
              <span className="size-12 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              <div><p className="font-semibold">{t("customer.checkout.processingPayment")}</p><DialogDescription>{t("customer.checkout.bankConfirmingCharge", { total: money(total, { currency: "ILS" }) })}</DialogDescription></div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-6">
              <CheckCircle2 className="h-14 w-14 text-success" />
              <div><p className="font-semibold">{t("customer.checkout.paymentSuccessful")}</p><DialogDescription>{t("customer.checkout.orderPlaced")}</DialogDescription></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
