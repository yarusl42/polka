import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CreditCard, Lock, MapPin, Wallet, CheckCircle2, Plus } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { EmptyState, ErrorState, FieldError, ListSkeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cartApi, catalogApi, ordersApi, profileApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "@/components/app/session";
import { addDays, cn, fmtDay, money, plural, sleep } from "@/lib/utils";

interface Line { key: string; productId: string; variantId: string; title: string; image: string; variantLabel: string; qty: number; price: number; originalPrice: number; sellerName: string }

export default function CheckoutPage() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { user } = useSession();
  const lineIds = (params.get("lines") ?? "").split(",").filter(Boolean);
  const buy = params.get("buy");
  const { data: cart, loading: l1, error: e1 } = useQuery(() => cartApi.get(), []);
  const { data: buyProduct, loading: l2 } = useQuery(() => (buy ? catalogApi.product(buy.split(":")[0]) : Promise.resolve(null)), [buy]);
  const { data: points } = useQuery(() => profileApi.pickupPoints(), []);
  const { data: methods } = useQuery(() => profileApi.paymentMethods(), []);
  const [pp, setPp] = useState<string>("");
  const [pm, setPm] = useState<string>("");
  const [card, setCard] = useState({ number: "", name: "", expiry: "", cvc: "" });
  const [cardErr, setCardErr] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<"idle" | "paying" | "done">("idle");

  useEffect(() => {
    if (!pp && user) setPp(user.defaultPickupPointId ?? user.savedPickupPointIds[0] ?? "");
  }, [user, pp]);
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
  if (!lines.length && stage === "idle")
    return <div className="container py-10"><EmptyState title="Нечего оформлять" description="Вы ничего не выбрали, или товаров уже нет в корзине." action={<Button asChild><Link to="/cart">Вернуться в корзину</Link></Button>} /></div>;

  const sellers = new Set(lines.map((l) => l.sellerName));
  const original = lines.reduce((a, l) => a + l.originalPrice * l.qty, 0);
  const total = lines.reduce((a, l) => a + l.price * l.qty, 0);
  const point = points.find((p) => p.id === pp);
  const sortedPoints = [...points].sort((a, b) => Number(user?.savedPickupPointIds.includes(b.id)) - Number(user?.savedPickupPointIds.includes(a.id)));

  function validateCard() {
    const e: Record<string, string> = {};
    const digits = card.number.replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19) e.number = "Введите номер карты из 13–19 цифр";
    if (!card.name.trim()) e.name = "Укажите имя владельца карты";
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry)) e.expiry = "Формат ММ/ГГ";
    if (!/^\d{3,4}$/.test(card.cvc)) e.cvc = "3 или 4 цифры";
    setCardErr(e);
    return !Object.keys(e).length;
  }

  async function placeOrder() {
    if (!point) return toast.error("Выберите пункт выдачи");
    let label = methods?.find((m) => m.id === pm)?.label ?? "";
    if (pm === "new") {
      if (!validateCard()) return;
      const digits = card.number.replace(/\D/g, "");
      label = `${digits.startsWith("4") ? "Visa" : digits.startsWith("5") ? "Mastercard" : "Карта"} •••• ${digits.slice(-4)}`;
    }
    if (!label) return toast.error("Выберите способ оплаты");
    setStage("paying");
    try {
      await sleep(1200); // simulated bank authorisation
      const res = await ordersApi.checkout(buy ? { buyNow: { productId: lines[0].productId, variantId: lines[0].variantId, qty: lines[0].qty }, pickupPointId: point.id, paymentMethodLabel: label } : { lineIds: lines.map((l) => l.key), pickupPointId: point.id, paymentMethodLabel: label });
      if (pm === "new") await profileApi.addCard({ number: card.number, name: card.name, expiry: card.expiry }).catch(() => undefined);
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
      <h1 className="text-2xl font-bold text-ink md:text-3xl">Оформление заказа</h1>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <section className="rounded-2xl border p-5">
            <h2 className="flex items-center gap-2 font-semibold"><MapPin className="h-5 w-5 text-primary" /> Пункт выдачи</h2>
            <div className="mt-4 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Пункт выдачи">
              {sortedPoints.map((p) => {
                const est = addDays(new Date(), p.deliveryDays + 1).toISOString();
                const active = pp === p.id;
                return (
                  <button key={p.id} role="radio" aria-checked={active} onClick={() => setPp(p.id)} className={cn("rounded-xl border-2 p-4 text-left transition-colors", active ? "border-primary bg-primary/[0.03]" : "hover:border-foreground/30")}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium">{p.name.replace("Пункт Polka · ", "")}</p>
                      {user?.defaultPickupPointId === p.id && <span className="rounded bg-muted px-1.5 py-0.5 text-[11px]">Основной</span>}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{p.address} · {p.hours}</p>
                    <p className="mt-2 text-sm font-medium text-success">Бесплатно · доставим {fmtDay(est)}</p>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border p-5">
            <h2 className="flex items-center gap-2 font-semibold"><CreditCard className="h-5 w-5 text-primary" /> Способ оплаты</h2>
            <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Способ оплаты">
              {methods?.map((m) => (
                <button key={m.id} role="radio" aria-checked={pm === m.id} onClick={() => setPm(m.id)} className={cn("flex items-center gap-3 rounded-xl border-2 p-3 text-left", pm === m.id ? "border-primary bg-primary/[0.03]" : "hover:border-foreground/30")}>
                  <span className="flex h-9 w-12 items-center justify-center rounded-md bg-muted">{m.kind === "wallet" ? <Wallet className="h-5 w-5" /> : <CreditCard className="h-5 w-5" />}</span>
                  <span className="flex-1 text-sm font-medium">{m.label}</span>
                  {m.isDefault && <span className="text-xs text-muted-foreground">Основной</span>}
                </button>
              ))}
              <button role="radio" aria-checked={pm === "new"} onClick={() => setPm("new")} className={cn("flex items-center gap-3 rounded-xl border-2 p-3 text-left", pm === "new" ? "border-primary bg-primary/[0.03]" : "hover:border-foreground/30")}>
                <span className="flex h-9 w-12 items-center justify-center rounded-md bg-muted"><Plus className="h-5 w-5" /></span>
                <span className="text-sm font-medium">Новая карта</span>
              </button>
            </div>
            {pm === "new" && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2 space-y-1.5"><Label htmlFor="cn">Номер карты</Label><Input id="cn" inputMode="numeric" placeholder="4242 4242 4242 4242" value={card.number} aria-invalid={!!cardErr.number} onChange={(e) => setCard({ ...card, number: e.target.value.replace(/[^\d ]/g, "").slice(0, 23) })} /><FieldError>{cardErr.number}</FieldError></div>
                <div className="sm:col-span-2 space-y-1.5"><Label htmlFor="nm">Имя владельца</Label><Input id="nm" value={card.name} aria-invalid={!!cardErr.name} onChange={(e) => setCard({ ...card, name: e.target.value })} /><FieldError>{cardErr.name}</FieldError></div>
                <div className="space-y-1.5"><Label htmlFor="ex">Срок действия</Label><Input id="ex" placeholder="ММ/ГГ" value={card.expiry} aria-invalid={!!cardErr.expiry} onChange={(e) => { let v = e.target.value.replace(/[^\d]/g, "").slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + "/" + v.slice(2); setCard({ ...card, expiry: v }); }} /><FieldError>{cardErr.expiry}</FieldError></div>
                <div className="space-y-1.5"><Label htmlFor="cv">CVC</Label><Input id="cv" inputMode="numeric" value={card.cvc} aria-invalid={!!cardErr.cvc} onChange={(e) => setCard({ ...card, cvc: e.target.value.replace(/\D/g, "").slice(0, 4) })} /><FieldError>{cardErr.cvc}</FieldError></div>
                <p className="sm:col-span-2 text-xs text-muted-foreground">Оплата демонстрационная: деньги с карты не списываются. Подойдёт любой тестовый номер.</p>
              </div>
            )}
          </section>

          <section className="rounded-2xl border p-5">
            <h2 className="font-semibold">Товары · {sellers.size > 1 ? `${plural(sellers.size, "продавец", "продавца", "продавцов")}, отправят отдельно` : `продавец ${[...sellers][0]}`}</h2>
            <ul className="mt-4 divide-y">
              {lines.map((l) => (
                <li key={l.key} className="flex gap-3 py-3">
                  <span className="h-16 w-14 shrink-0 overflow-hidden rounded-lg"><ProductImage src={l.image} alt="" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm font-medium">{l.title}</p>
                    <p className="text-xs text-muted-foreground">{[l.variantLabel, l.sellerName].filter(Boolean).join(" · ")}</p>
                    <p className="text-xs text-muted-foreground">{l.qty} шт.</p>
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
              <div className="flex justify-between"><span className="text-muted-foreground">Товары</span><span>{money(original)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Скидка</span><span className="text-sale">−{money(original - total)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Доставка</span><span className="text-success">Бесплатно</span></div>
              {point && <div className="flex justify-between"><span className="text-muted-foreground">Ожидаемая доставка</span><span>{fmtDay(addDays(new Date(), point.deliveryDays + 1).toISOString())}</span></div>}
            </div>
            <div className="flex items-end justify-between border-t pt-3"><span className="font-semibold">К оплате</span><span className="text-2xl font-bold text-ink">{money(total)}</span></div>
            <Button size="lg" className="w-full" onClick={placeOrder} disabled={stage !== "idle"}><Lock /> Оплатить {money(total)}</Button>
            <p className="text-center text-xs text-muted-foreground">Нажимая «Оплатить», вы соглашаетесь с условиями маркетплейса. Оплата демонстрационная.</p>
          </div>
        </aside>
      </div>

      <Dialog open={stage !== "idle"}>
        <DialogContent className="max-w-sm text-center [&>button]:hidden" onInteractOutside={(e) => e.preventDefault()}>
          <DialogTitle className="sr-only">Оплата</DialogTitle>
          {stage === "paying" ? (
            <div className="flex flex-col items-center gap-4 py-6">
              <span className="size-12 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              <div><p className="font-semibold">Обрабатываем платёж</p><DialogDescription>Банк подтверждает списание {money(total)}…</DialogDescription></div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-6">
              <CheckCircle2 className="h-14 w-14 text-success" />
              <div><p className="font-semibold">Оплата прошла</p><DialogDescription>Заказ оформлен.</DialogDescription></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
