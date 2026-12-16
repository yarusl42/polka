import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Flag, MapPin, MessageCircle, ShieldCheck, ShoppingCart, Store, Truck, Zap } from "lucide-react";
import { ContactStoreDialog, ReportDialog } from "@/components/messages/Dialogs";
import { usePageTitle } from "@/hooks/usePageTitle";
import { ProductImage } from "@/components/ProductArt";
import { FavoriteButton, ProductRail, useFavoriteIds } from "@/components/ProductCard";
import { ErrorState, Price, QtyStepper, RatingInline, Stars } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { cartApi, catalogApi, variantImage, type VariantWithStock } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "@/components/app/session";
import { cn, discountPct, fmtDate, fmtDay, money, num } from "@/lib/utils";
import { AXIS, axisLabel } from "@/lib/variants";
import { categoryName } from "@/lib/categories";
import { t } from "@/i18n";

export default function ProductPage() {
  const { id = "" } = useParams();
  const { data: p, loading, error, refetch } = useQuery(() => catalogApi.product(id), [id]);
  const { data: similar } = useQuery(() => catalogApi.similar(id), [id]);
  const favs = useFavoriteIds();
  const { user } = useSession();
  const nav = useNavigate();
  const [sel, setSel] = useState<Record<string, string>>({});
  const [imgIdx, setImgIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState<"cart" | "buy" | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [report, setReport] = useState<{ type: "product" | "review"; id: string } | null>(null);
  usePageTitle(p ? `${p.title} · ${p.seller.name}` : undefined);
  /** Signed-out visitors sign in first and come back here */
  const signedIn = (fn: () => void) => () => (user ? fn() : nav("/login", { state: { from: `/product/${id}` } }));

  // Preselect first available variant
  useEffect(() => {
    if (!p) return;
    const first = p.variants.find((v) => v.available > 0) ?? p.variants[0];
    setSel(first ? { ...first.options } : {});
    setImgIdx(0);
    setQty(1);
  }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const axes = p?.product.variantAxes ?? [];
  const variant: VariantWithStock | undefined = useMemo(() => p?.variants.find((v) => axes.every((a) => v.options[a] === sel[a])) ?? (axes.length === 0 ? p?.variants[0] : undefined), [p, sel, axes]);
  const images = useMemo(() => (p ? p.product.images.map((im) => variantImage(im, variant?.colorHex)) : []), [p, variant]);

  if (error) return <div className="container py-10"><ErrorState error={error} onRetry={refetch} /></div>;
  if (loading || !p) {
    return (
      <div className="container grid gap-8 py-6 md:grid-cols-2">
        <Skeleton className="aspect-square w-full rounded-2xl" />
        <div className="space-y-4"><Skeleton className="h-8 w-3/4" /><Skeleton className="h-5 w-1/3" /><Skeleton className="h-10 w-1/2" /><Skeleton className="h-24 w-full" /><Skeleton className="h-12 w-full" /></div>
      </div>
    );
  }

  const price = variant?.price ?? p.price;
  const original = variant?.originalPrice ?? p.originalPrice;
  const available = variant?.available ?? 0;
  const pct = discountPct(price, original);
  const isOwnerPreview = p.isOwnerPreview;

  async function add(mode: "cart" | "buy") {
    if (!user) return nav("/login", { state: { from: `/product/${id}` } });
    if (!variant) return toast.error(t("customer.product.choose", { value: axes.filter((a) => !sel[a]).join(t("customer.product.and")).toLowerCase() || t("customer.product.option") }));
    if (mode === "buy") return nav(`/checkout?buy=${p!.id}:${variant.id}:${qty}`);
    setBusy(mode);
    try {
      await cartApi.add(p!.id, variant.id, qty);
      toast.success(t("customer.product.addedCartPcs", { qty }), { action: { label: t("customer.product.addCart"), onClick: () => nav("/cart") } });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const optionValues = (axis: string) => [...new Set(p.variants.map((v) => v.options[axis]))];
  const optionAvailable = (axis: string, value: string) =>
    p.variants.some((v) => v.options[axis] === value && v.available > 0 && axes.filter((a) => a !== axis).every((a) => !sel[a] || v.options[a] === sel[a]));

  return (
    <div className="container py-4 md:py-6">
      <nav aria-label={t("customer.product.breadcrumbs")} className="mb-4 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <Link to="/" className="hover:text-foreground">{t("customer.product.home")}</Link> /
        <Link to={`/catalog?category=${p.category.slug}`} className="hover:text-foreground">{categoryName(p.category.slug)}</Link> /
        <span className="truncate text-foreground">{p.brand}</span>
      </nav>
      {p.product.blockedAt && <div className="mb-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-800" role="alert">{t("moderation.productBlockedBanner", { reason: p.product.blockReason ?? "" })}</div>}
      {isOwnerPreview && !p.product.blockedAt && <div className="mb-4 rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900">{t("customer.product.sellerPreviewProduct")}{" "}<b>{p.status === "draft" ? t("customer.product.drafts") : p.status === "archived" ? t("customer.product.archived") : p.status}</b> {" "}{t("customer.product.notVisibleCustomers")}</div>}

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_320px] lg:gap-8">
        {/* Gallery */}
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <div className="flex gap-2 sm:flex-col" role="tablist" aria-label={t("customer.product.productPhoto")}>
            {images.map((im, i) => (
              <button key={i} role="tab" aria-selected={i === imgIdx} aria-label={t("customer.product.photo", { value: i + 1 })} onClick={() => setImgIdx(i)} className={cn("h-16 w-16 overflow-hidden rounded-lg border-2 sm:h-20 sm:w-20", i === imgIdx ? "border-primary" : "border-transparent opacity-80 hover:opacity-100")}>
                <ProductImage src={im} alt="" />
              </button>
            ))}
          </div>
          <div className="relative aspect-square flex-1 overflow-hidden rounded-2xl bg-muted">
            <ProductImage src={images[imgIdx] ?? images[0]} alt={p.title} />
            {pct > 0 && <span className="absolute start-3 top-3 rounded-lg bg-sale px-2 py-1 text-sm font-bold text-white">−{pct}%</span>}
            {images.length > 1 && (
              <>
                <button aria-label={t("customer.product.previousPhoto")} onClick={() => setImgIdx((imgIdx - 1 + images.length) % images.length)} className="absolute start-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 shadow"><ChevronLeft className="h-5 w-5 rtl:-scale-x-100" /></button>
                <button aria-label={t("customer.product.nextPhoto")} onClick={() => setImgIdx((imgIdx + 1) % images.length)} className="absolute end-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 shadow"><ChevronRight className="h-5 w-5 rtl:-scale-x-100" /></button>
              </>
            )}
          </div>
        </div>

        {/* Info */}
        <div className="min-w-0">
          <p className="text-sm font-medium text-primary">{p.brand}</p>
          <h1 className="mt-1 text-2xl font-bold leading-tight text-ink">{p.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <a href="#reviews" className="hover:underline"><RatingInline rating={p.rating} count={p.reviewCount} /></a>
            <span className="text-xs text-muted-foreground">{t("customer.product.boughtTimes", { sold: num(p.sold) })}</span>
          </div>

          {axes.map((axis) => (
            <div key={axis} className="mt-5">
              <p className="mb-2 text-sm"><span className="text-muted-foreground">{axisLabel(axis)}:</span> <span className="font-medium">{sel[axis] ?? "choose"}</span></p>
              <div className="flex flex-wrap gap-2">
                {optionValues(axis).map((val) => {
                  const ok = optionAvailable(axis, val);
                  const hex = axis === AXIS.color ? p.variants.find((v) => v.options[AXIS.color] === val)?.colorHex : undefined;
                  const active = sel[axis] === val;
                  return (
                    <button
                      key={val}
                      onClick={() => setSel((s) => ({ ...s, [axis]: val }))}
                      aria-pressed={active}
                      className={cn("relative flex min-w-12 items-center gap-2 rounded-lg border-2 px-3 py-2 text-sm transition-colors", active ? "border-ink" : "border-border hover:border-foreground/40", !ok && "text-muted-foreground line-through decoration-1")}
                    >
                      {hex && <span className="h-4 w-4 rounded-full border" style={{ background: hex }} />}
                      {val}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="mt-6">
            <h2 className="mb-2 font-semibold">{t("customer.product.aboutProduct")}</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">{p.product.description}</p>
          </div>
          {p.product.specs.length > 0 && (
            <dl className="mt-5 divide-y rounded-xl border text-sm">
              {p.product.specs.map((s) => (
                <div key={s.label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 px-4 py-2.5">
                  <dt className="text-muted-foreground">{s.label}</dt>
                  <dd className="font-medium">{s.value}</dd>
                </div>
              ))}
              {variant?.sku && <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 px-4 py-2.5"><dt className="text-muted-foreground">{t("customer.product.sku")}</dt><dd className="font-mono text-xs">{variant.sku}</dd></div>}
            </dl>
          )}
        </div>

        {/* Buy box */}
        <div className="md:col-span-2 lg:col-span-1">
          <div className="sticky top-32 space-y-4 rounded-2xl border p-5 shadow-sm">
            <div>
              <Price price={price} original={original} size="xl" />
              {pct > 0 && <p className="mt-1 text-sm text-sale">{t("customer.product.save", { value: money(original - price) })}</p>}
            </div>
            <div className="text-sm">
              {available > 10 && <Badge tone="success" dot>{t("customer.product.stock")}</Badge>}
              {available > 0 && available <= 10 && <Badge tone="warning" dot>{t("customer.product.onlyLeft", { available })}</Badge>}
              {variant && available === 0 && <Badge tone="danger" dot>{t("customer.product.outStock")}</Badge>}
              {!variant && <Badge tone="neutral">{t("customer.product.chooseVariant")}</Badge>}
            </div>
            <div className="flex items-center gap-3">
              <QtyStepper value={qty} max={Math.max(1, available)} onChange={setQty} disabled={!available} />
              <span className="text-xs text-muted-foreground">{available > 0 ? t("customer.product.available", { available }) : ""}</span>
            </div>
            <div className="grid gap-2">
              <Button size="lg" onClick={() => add("cart")} loading={busy === "cart"} disabled={!variant || available === 0 || isOwnerPreview}><ShoppingCart /> {" "}{t("customer.product.addCart")}</Button>
              <Button size="lg" variant="ink" onClick={() => add("buy")} disabled={!variant || available === 0 || isOwnerPreview}><Zap /> {" "}{t("customer.product.buyNow")}</Button>
              <FavoriteButton productId={p.id} active={favs.has(p.id)} withLabel className="h-11 rounded-lg border text-sm font-medium hover:bg-muted" />
            </div>
            <div className="space-y-3 border-t pt-4 text-sm">
              <div className="flex gap-3"><Truck className="h-5 w-5 shrink-0 text-primary" /><div><p className="font-medium">{t("customer.product.delivery", { estimatedDelivery: fmtDay(p.estimatedDelivery) })}</p><p className="text-xs text-muted-foreground">{t("customer.product.freePolkaPoint")}</p></div></div>
              <div className="flex gap-3"><MapPin className="h-5 w-5 shrink-0 text-primary" /><div><p className="font-medium">{t("customer.product.pickupSixDigitCode")}</p><p className="text-xs text-muted-foreground">{t("customer.product.stored7DaysAfter")}</p></div></div>
              <div className="flex gap-3"><ShieldCheck className="h-5 w-5 shrink-0 text-primary" /><div><p className="font-medium">{t("customer.product.returnsWithin14Days")}</p><p className="text-xs text-muted-foreground">{t("customer.product.returnedAnyPolkaPoint")}</p></div></div>
            </div>
          </div>
          <Link to={`/catalog?q=${encodeURIComponent(p.seller.name.split(" ")[0])}`} className="mt-4 flex items-center gap-3 rounded-2xl border p-4 hover:bg-muted/50">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl text-white" style={{ background: p.seller.color }}><Store className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{p.seller.name}</p>
              <p className="text-xs text-muted-foreground">{t("customer.product.otherPolkaSince", { rating: p.seller.rating, productCount: p.seller.productCount, getFullYear: new Date(p.seller.since).getFullYear() })}</p>
            </div>
          </Link>
          {!p.isOwnerPreview && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={signedIn(() => setContactOpen(true))}><MessageCircle /> {t("msg.askStore")}</Button>
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={signedIn(() => setReport({ type: "product", id: p.id }))}><Flag /> {t("report.reportProduct")}</Button>
            </div>
          )}
          <ContactStoreDialog open={contactOpen} onOpenChange={setContactOpen} sellerId={p.seller.id} storeName={p.seller.name} productId={p.id} productTitle={p.title} />
          {report && <ReportDialog open onOpenChange={(o) => !o && setReport(null)} targetType={report.type} targetId={report.id} />}
        </div>
      </div>

      {/* Mobile buy bar */}
      <div className="fixed inset-x-0 bottom-[60px] z-20 flex items-center gap-3 border-t bg-background/95 px-4 py-2.5 backdrop-blur md:hidden">
        <div className="min-w-0 flex-1"><Price price={price} original={original} size="md" /></div>
        <Button onClick={() => add("cart")} loading={busy === "cart"} disabled={!variant || available === 0 || isOwnerPreview}><ShoppingCart /> {" "}{t("customer.product.addCart")}</Button>
      </div>

      {/* Reviews */}
      <section id="reviews" className="mt-12 scroll-mt-32">
        <h2 className="text-xl font-bold text-ink md:text-2xl">{t("customer.product.customerReviews")}</h2>
        <div className="mt-5 grid gap-8 md:grid-cols-[260px_1fr]">
          <div>
            <div className="flex items-end gap-2"><span className="text-4xl font-bold">{p.rating ? p.rating.toFixed(1) : "–"}</span><span className="pb-1 text-sm text-muted-foreground">{t("customer.product.out5")}</span></div>
            <Stars value={p.rating} size={18} className="mt-1" />
            <p className="mt-1 text-sm text-muted-foreground">{t("customer.product.other", { count: p.reviewCount })}</p>
            <div className="mt-4 space-y-1.5">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = p.ratingBreakdown[n - 1];
                return (
                  <div key={n} className="flex items-center gap-2 text-sm">
                    <span className="w-3 text-muted-foreground">{n}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-2 rounded-full bg-amber-400" style={{ width: `${p.reviewCount ? (c / p.reviewCount) * 100 : 0}%` }} /></div>
                    <span className="w-6 text-end text-xs text-muted-foreground">{c}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">{t("customer.product.onlyCustomersWhoReceived")}</p>
          </div>
          <div className="space-y-4">
            {p.reviews.length === 0 && <p className="text-sm text-muted-foreground">{t("customer.product.noReviewsYetFirst")}</p>}
            {p.reviews.slice(0, 8).map((r) => (
              <article key={r.id} className="rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><span className="font-medium">{r.authorName}</span><Stars value={r.rating} /></div>
                  <span className="text-xs text-muted-foreground">{fmtDate(r.createdAt)}</span>
                </div>
                {r.variantLabel && <p className="mt-1 text-xs text-muted-foreground">{t("customer.product.variant", { variantLabel: r.variantLabel })}</p>}
                <p className="mt-2 text-sm leading-relaxed">{r.text}</p>
                <button type="button" className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={signedIn(() => setReport({ type: "review", id: r.id }))}>
                  <Flag className="h-3 w-3" /> {t("report.reportReview")}
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>

      {similar && similar.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-xl font-bold text-ink md:text-2xl">{t("customer.product.similarProducts")}</h2>
          <ProductRail items={similar} />
        </section>
      )}
    </div>
  );
}
