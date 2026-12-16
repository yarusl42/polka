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
import { cn, plural } from "@/lib/utils";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "popular", label: "По популярности" },
  { value: "rating", label: "По рейтингу" },
  { value: "price_asc", label: "Сначала дешевле" },
  { value: "price_desc", label: "Сначала дороже" },
  { value: "newest", label: "Новинки" },
  { value: "discount", label: "По размеру скидки" },
];

export default function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const sort = (params.get("sort") as SortKey) || "popular";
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
  const title = q ? `Результаты по запросу «${q}»` : data?.category?.name ?? (tag === "featured" ? "Выбор редакции" : onSale ? "Скидки" : "Все товары");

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
          <p className="mt-1 text-sm text-muted-foreground">{loading ? "Загрузка…" : plural(data?.total ?? 0, "товар", "товара", "товаров")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="lg:hidden" onClick={() => setSheet(true)}>
            <SlidersHorizontal /> Фильтры {activeCount > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-white">{activeCount}</span>}
          </Button>
          <Select value={sort} onValueChange={(v) => set("sort", v)}>
            <SelectTrigger className="w-[190px]" aria-label="Сортировка"><SelectValue /></SelectTrigger>
            <SelectContent align="end">
              {SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      {(q || activeCount > 0) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {q && <Chip onClear={() => set("q", null)}>Поиск: {q}</Chip>}
          {brands.map((b) => <Chip key={b} onClear={() => set("brand", null, (p) => { p.delete("brand"); brands.filter((x) => x !== b).forEach((x) => p.append("brand", x)); })}>{b}</Chip>)}
          {minPrice != null && <Chip onClear={() => set("min", null)}>От {minPrice} ₪</Chip>}
          {maxPrice != null && <Chip onClear={() => set("max", null)}>До {maxPrice} ₪</Chip>}
          {minRating != null && <Chip onClear={() => set("rating", null)}>от {minRating} звёзд</Chip>}
          {inStock && <Chip onClear={() => set("stock", null)}>В наличии</Chip>}
          {onSale && <Chip onClear={() => set("onSale", null)}>Со скидкой</Chip>}
          {tag && <Chip onClear={() => set("tag", null)}>Выбор редакции</Chip>}
        </div>
      )}
      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block">{filters}</aside>
        <div className="min-w-0">
          {error && <ErrorState error={error} onRetry={refetch} />}
          {loading && <GridSkeleton count={10} />}
          {data && !data.items.length && (
            <EmptyState icon={SearchX} title="Ничего не найдено" description="Измените запрос или уберите часть фильтров." action={<Button variant="outline" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Сбросить всё</Button>} />
          )}
          {data && data.items.length > 0 && <ProductGrid items={data.items} className="xl:grid-cols-4" />}
        </div>
      </div>
      <Dialog open={sheet} onOpenChange={setSheet}>
        <SheetContent side="bottom">
          <DialogTitle>Фильтры</DialogTitle>
          {filters}
          <Button size="lg" onClick={() => setSheet(false)}>Показать {plural(data?.total ?? 0, "товар", "товара", "товаров")}</Button>
        </SheetContent>
      </Dialog>
    </div>
  );
}

function Chip({ children, onClear }: { children: React.ReactNode; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pl-3 pr-1 text-sm">
      {children}
      <button aria-label="Убрать фильтр" onClick={onClear} className="rounded-full p-1 hover:bg-background"><X className="h-3.5 w-3.5" /></button>
    </span>
  );
}

function Filters(props: {
  categories: { id: string; slug: string; name: string }[]; category: string; brandsAvailable: string[]; brands: string[]; priceBounds: number[];
  minPrice?: number; maxPrice?: number; minRating?: number; inStock: boolean; onSale: boolean;
  set: (k: string, v: string | null, extra?: (p: URLSearchParams) => void) => void; reset: () => void;
}) {
  const { set } = props;
  const [min, setMin] = useState(props.minPrice?.toString() ?? "");
  const [max, setMax] = useState(props.maxPrice?.toString() ?? "");
  useEffect(() => { setMin(props.minPrice?.toString() ?? ""); setMax(props.maxPrice?.toString() ?? ""); }, [props.minPrice, props.maxPrice]);
  const priceInvalid = min !== "" && max !== "" && Number(min) > Number(max);
  return (
    <div className="space-y-6 text-sm">
      <div>
        <p className="mb-2 font-semibold">Категория</p>
        <div className="flex flex-wrap gap-1.5 lg:flex-col lg:items-stretch lg:gap-0.5">
          <button onClick={() => set("category", null)} className={cn("rounded-lg px-3 py-1.5 text-left", !props.category ? "bg-ink text-white" : "bg-muted lg:bg-transparent lg:hover:bg-muted")}>Все категории</button>
          {props.categories.map((c) => (
            <button key={c.id} onClick={() => set("category", c.slug, (p) => p.delete("brand"))} className={cn("rounded-lg px-3 py-1.5 text-left", props.category === c.slug ? "bg-ink text-white" : "bg-muted lg:bg-transparent lg:hover:bg-muted")}>{c.name}</button>
          ))}
        </div>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (priceInvalid) return; set("min", min || null, (p) => (max ? p.set("max", max) : p.delete("max"))); }}>
        <p className="mb-2 font-semibold">Цена, ₪</p>
        <div className="flex items-center gap-2">
          <Input inputMode="numeric" aria-label="Минимальная цена" placeholder={`от ${Math.floor(props.priceBounds[0] ?? 0)}`} value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d]/g, ""))} />
          <span className="text-muted-foreground">–</span>
          <Input inputMode="numeric" aria-label="Максимальная цена" placeholder={`до ${Math.ceil(props.priceBounds[1] ?? 0)}`} value={max} onChange={(e) => setMax(e.target.value.replace(/[^\d]/g, ""))} />
        </div>
        {priceInvalid && <p className="mt-1 text-xs text-destructive">Минимум больше максимума</p>}
        <Button type="submit" variant="outline" size="sm" className="mt-2 w-full" disabled={priceInvalid}>Применить</Button>
      </form>
      <div>
        <p className="mb-2 font-semibold">Рейтинг</p>
        <div className="flex gap-1.5">
          {[4.5, 4, 3].map((r) => (
            <button key={r} onClick={() => set("rating", props.minRating === r ? null : String(r))} className={cn("rounded-lg border px-3 py-1.5", props.minRating === r ? "border-ink bg-ink text-white" : "hover:bg-muted")}>{r}+ ★</button>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <label className="flex items-center justify-between gap-3"><span className="font-semibold">Только в наличии</span><Switch checked={props.inStock} onCheckedChange={(v) => set("stock", v ? "1" : null)} /></label>
        <label className="flex items-center justify-between gap-3"><span className="font-semibold">Со скидкой</span><Switch checked={props.onSale} onCheckedChange={(v) => set("onSale", v ? "1" : null)} /></label>
      </div>
      {props.brandsAvailable.length > 0 && (
        <div>
          <p className="mb-2 font-semibold">Бренд</p>
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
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
      <Button variant="ghost" size="sm" className="w-full" onClick={props.reset}>Сбросить фильтры</Button>
    </div>
  );
}
