import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { SlidersHorizontal, SearchX, X } from "lucide-react";
import { ProductGrid } from "@/components/ProductCard";
import { EmptyState, ErrorState, GridSkeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogTitle, SheetContent } from "@/components/ui/dialog";
import { catalogApi, type SortKey } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, money } from "@/lib/utils";
import { categoryName } from "@/lib/categories";
import { t } from "@/i18n";
import { usePageTitle } from "@/hooks/usePageTitle";
import { convert, currencySymbol, displayCurrency, fromDisplay } from "@/lib/currency";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "relevance", label: t("customer.catalog.relevance") },
  { value: "popular", label: t("customer.catalog.mostPopular") },
  { value: "rating", label: t("customer.catalog.topRated") },
  { value: "price_asc", label: t("customer.catalog.priceLowHigh") },
  { value: "price_desc", label: t("customer.catalog.priceHighLow") },
  { value: "newest", label: t("customer.catalog.newest") },
  { value: "discount", label: t("customer.catalog.biggestDiscount") },
];

export default function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const sort = (params.get("sort") as SortKey) || (q ? "relevance" : "popular");
  const minPrice = params.get("min") ? Number(params.get("min")) : undefined;
  const maxPrice = params.get("max") ? Number(params.get("max")) : undefined;
  const minRating = params.get("rating") ? Number(params.get("rating")) : undefined;
  const inStock = params.get("stock") === "1";
  const onSale = params.get("onSale") === "1";
  const brands = params.getAll("brand");
  const tag = params.get("tag") ?? undefined;
  const [sheet, setSheet] = useState(false);

  const query = { q, category: category || undefined, sort, minPrice, maxPrice, minRating, inStock, onSale, brands, tag };
  const { data, loading, error, refetch } = useQuery(() => catalogApi.list(query), [query]);
  const { data: categories } = useQuery(() => catalogApi.categories(), []);

  function set(key: string, value: string | null, extra?: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(params);
    if (value == null || value === "") next.delete(key);
    else next.set(key, value);
    extra?.(next);
    setParams(next, { replace: true });
  }
  const activeCount = [minPrice, maxPrice, minRating, inStock || undefined, onSale || undefined, tag].filter((x) => x != null).length + brands.length;
  const title = q ? t("customer.catalog.results", { q }) : (data?.category ? categoryName(data.category.slug) : undefined) ?? (tag === "featured" ? t("customer.catalog.editorSChoice") : onSale ? t("customer.catalog.deals") : t("customer.catalog.allProducts"));

  usePageTitle(title);

  const filters = (
    <Filters
      categories={categories ?? []}
      category={category}
      brandsAvailable={data?.brands ?? []}
      brands={brands}
      priceBounds={data?.priceBounds ?? [0, 0]}
      minPrice={minPrice}
      maxPrice={maxPrice}
      minRating={minRating}
      inStock={inStock}
      onSale={onSale}
      set={set}
      reset={() => setParams(new URLSearchParams(q ? { q } : {}), { replace: true })}
    />
  );

  return (
    <div className="container pt-5">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink md:text-3xl">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{loading ? t("customer.catalog.loading") : t("customer.catalog.other", { count: data?.total ?? 0 })}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="lg:hidden" onClick={() => setSheet(true)}>
            <SlidersHorizontal /> {" "}{t("customer.catalog.filters")}{" "}{activeCount > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-white">{activeCount}</span>}
          </Button>
          <Select value={sort} onValueChange={(v) => set("sort", v)}>
            <SelectTrigger className="w-[190px]" aria-label={t("customer.catalog.sort")}><SelectValue /></SelectTrigger>
            <SelectContent align="end">
              {SORTS.filter((s) => q || s.value !== "relevance").map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      {(q || activeCount > 0) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {q && <Chip onClear={() => set("q", null)}>{t("customer.catalog.search", { q })}</Chip>}
          {brands.map((b) => <Chip key={b} onClear={() => set("brand", null, (p) => { p.delete("brand"); brands.filter((x) => x !== b).forEach((x) => p.append("brand", x)); })}>{b}</Chip>)}
          {minPrice != null && <Chip onClear={() => set("min", null)}>{t("customer.catalog.from", { minPrice: money(minPrice) })}</Chip>}
          {maxPrice != null && <Chip onClear={() => set("max", null)}>{t("customer.catalog.up", { maxPrice: money(maxPrice) })}</Chip>}
          {minRating != null && <Chip onClear={() => set("rating", null)}>{t("customer.catalog.stars", { minRating })}</Chip>}
          {inStock && <Chip onClear={() => set("stock", null)}>{t("customer.catalog.stock")}</Chip>}
          {onSale && <Chip onClear={() => set("onSale", null)}>{t("customer.catalog.sale")}</Chip>}
          {tag && <Chip onClear={() => set("tag", null)}>{t("customer.catalog.editorSChoice")}</Chip>}
        </div>
      )}
      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block">{filters}</aside>
        <div className="min-w-0">
          {error && <ErrorState error={error} onRetry={refetch} />}
          {loading && <GridSkeleton count={10} />}
          {data && !data.items.length && (
            <EmptyState icon={SearchX} title={t("customer.catalog.nothingFound")} description={t("customer.catalog.changeSearchRemoveSome")} action={<Button variant="outline" onClick={() => setParams(new URLSearchParams(), { replace: true })}>{t("customer.catalog.resetAll")}</Button>} />
          )}
          {data?.fuzzy && data.items.length > 0 && q && (
            <p className="mb-4 rounded-lg bg-muted px-4 py-3 text-sm" role="status">{t("customer.catalog.fuzzyNotice", { q })}</p>
          )}
          {data && data.items.length > 0 && <ProductGrid items={data.items} className="xl:grid-cols-4" />}
        </div>
      </div>
      <Dialog open={sheet} onOpenChange={setSheet}>
        <SheetContent side="bottom">
          <DialogTitle>{t("customer.catalog.filters")}</DialogTitle>
          {filters}
          <Button size="lg" onClick={() => setSheet(false)}>{t("customer.catalog.showOther", { value: data?.total ?? 0 })}</Button>
        </SheetContent>
      </Dialog>
    </div>
  );
}

function Chip({ children, onClear }: { children: React.ReactNode; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted py-1 ps-3 pe-1 text-sm">
      {children}
      <button aria-label={t("customer.catalog.removeFilter")} onClick={onClear} className="rounded-full p-1 hover:bg-background"><X className="h-3.5 w-3.5" /></button>
    </span>
  );
}

function Filters(props: {
  categories: { id: string; slug: string }[]; category: string; brandsAvailable: string[]; brands: string[]; priceBounds: number[];
  minPrice?: number; maxPrice?: number; minRating?: number; inStock: boolean; onSale: boolean;
  set: (k: string, v: string | null, extra?: (p: URLSearchParams) => void) => void; reset: () => void;
}) {
  const { set } = props;
  // Prices in the URL are in shekels; the fields show the display currency
  const shown = (v?: number) => (v == null ? "" : String(Math.round(convert(v))));
  const [min, setMin] = useState(shown(props.minPrice));
  const [max, setMax] = useState(shown(props.maxPrice));
  useEffect(() => { setMin(shown(props.minPrice)); setMax(shown(props.maxPrice)); }, [props.minPrice, props.maxPrice, displayCurrency()]);
  const toIls = (v: string) => (v ? String(Math.round(fromDisplay(Number(v)))) : null);
  const priceInvalid = min !== "" && max !== "" && Number(min) > Number(max);
  return (
    <div className="space-y-6 text-sm">
      <div>
        <p className="mb-2 font-semibold">{t("customer.catalog.category")}</p>
        <div className="flex flex-wrap gap-1.5 lg:flex-col lg:items-stretch lg:gap-0.5">
          <button onClick={() => set("category", null)} className={cn("rounded-lg px-3 py-1.5 text-start", !props.category ? "bg-ink text-white" : "bg-muted lg:bg-transparent lg:hover:bg-muted")}>{t("customer.catalog.allCategories")}</button>
          {props.categories.map((c) => (
            <button key={c.id} onClick={() => set("category", c.slug, (p) => p.delete("brand"))} className={cn("rounded-lg px-3 py-1.5 text-start", props.category === c.slug ? "bg-ink text-white" : "bg-muted lg:bg-transparent lg:hover:bg-muted")}>{categoryName(c.slug)}</button>
          ))}
        </div>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (priceInvalid) return; set("min", toIls(min), (p) => (max ? p.set("max", toIls(max)!) : p.delete("max"))); }}>
        <p className="mb-2 font-semibold">{t("customer.catalog.price", { symbol: currencySymbol() })}</p>
        <div className="flex items-center gap-2">
          <Input inputMode="numeric" aria-label={t("customer.catalog.minimumPrice")} placeholder={t("customer.catalog.from2", { floor: Math.floor(convert(props.priceBounds[0] ?? 0)) })} value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d]/g, ""))} />
          <span className="text-muted-foreground">–</span>
          <Input inputMode="numeric" aria-label={t("customer.catalog.maximumPrice")} placeholder={t("customer.catalog.up2", { ceil: Math.ceil(convert(props.priceBounds[1] ?? 0)) })} value={max} onChange={(e) => setMax(e.target.value.replace(/[^\d]/g, ""))} />
        </div>
        {priceInvalid && <p className="mt-1 text-xs text-destructive">{t("customer.catalog.minimumHigherThanMaximum")}</p>}
        <Button type="submit" variant="outline" size="sm" className="mt-2 w-full" disabled={priceInvalid}>{t("customer.catalog.apply")}</Button>
      </form>
      <div>
        <p className="mb-2 font-semibold">{t("customer.catalog.rating")}</p>
        <div className="flex gap-1.5">
          {[4.5, 4, 3].map((r) => (
            <button key={r} onClick={() => set("rating", props.minRating === r ? null : String(r))} className={cn("rounded-lg border px-3 py-1.5", props.minRating === r ? "border-ink bg-ink text-white" : "hover:bg-muted")}>{r}+ ★</button>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <label className="flex items-center justify-between gap-3"><span className="font-semibold">{t("customer.catalog.stockOnly")}</span><Switch checked={props.inStock} onCheckedChange={(v) => set("stock", v ? "1" : null)} /></label>
        <label className="flex items-center justify-between gap-3"><span className="font-semibold">{t("customer.catalog.sale")}</span><Switch checked={props.onSale} onCheckedChange={(v) => set("onSale", v ? "1" : null)} /></label>
      </div>
      {props.brandsAvailable.length > 0 && (
        <div>
          <p className="mb-2 font-semibold">{t("customer.catalog.brand")}</p>
          <div className="max-h-56 space-y-2 overflow-y-auto pe-1">
            {props.brandsAvailable.map((b) => {
              const checked = props.brands.includes(b);
              return (
                <div key={b} className="flex items-center gap-2">
                  <Checkbox id={`b-${b}`} checked={checked} onCheckedChange={(v) => set("brand", null, (p) => { p.delete("brand"); const next = v ? [...props.brands, b] : props.brands.filter((x) => x !== b); next.forEach((x) => p.append("brand", x)); })} />
                  <Label htmlFor={`b-${b}`} className="cursor-pointer font-normal">{b}</Label>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <Button variant="ghost" size="sm" className="w-full" onClick={props.reset}>{t("customer.catalog.resetFilters")}</Button>
    </div>
  );
}
