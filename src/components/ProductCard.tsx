import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Heart, ShoppingCart } from "lucide-react";
import { ProductImage } from "./ProductArt";
import { RatingInline } from "./common";
import { Button } from "./ui/button";
import { catalogApi, cartApi, favoritesApi, type ProductCardData } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "./app/session";
import { cn, discountPct, money } from "@/lib/utils";
import { useState } from "react";

export function useFavoriteIds() {
  const { user } = useSession();
  const { data } = useQuery(() => (user?.role === "customer" ? favoritesApi.ids() : Promise.resolve([] as string[])), [user?.id]);
  return new Set(data ?? []);
}

export function FavoriteButton({ productId, active, className, withLabel }: { productId: string; active: boolean; className?: string; withLabel?: boolean }) {
  const { user } = useSession();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={active ? "Убрать из избранного" : "Добавить в избранное"}
      disabled={busy}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!user) return nav("/login");
        if (user.role !== "customer") return toast.info("Войдите как покупатель, чтобы добавлять в избранное");
        setBusy(true);
        try {
          const on = await favoritesApi.toggle(productId);
          toast.success(on ? "Добавлено в избранное" : "Убрано из избранного");
        } catch (err) {
          toast.error((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
      className={cn("inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
    >
      <Heart className={cn("h-5 w-5", active ? "fill-primary text-primary" : "")} />
      {withLabel && <span>{active ? "В избранном" : "В избранное"}</span>}
    </button>
  );
}

export function ProductCard({ p, fav }: { p: ProductCardData; fav: boolean }) {
  const pct = discountPct(p.price, p.originalPrice);
  const { user } = useSession();
  const nav = useNavigate();
  const [adding, setAdding] = useState(false);
  const out = p.available <= 0;
  return (
    <div className="group relative flex flex-col">
      <Link to={`/product/${p.id}`} className="relative block overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <div className="aspect-[4/5] w-full overflow-hidden bg-muted transition-transform duration-300 group-hover:scale-[1.02]">
          <ProductImage src={p.image} alt={p.title} />
        </div>
        <div className="absolute left-2 top-2 flex flex-col items-start gap-1">
          {pct > 0 && <span className="rounded-md bg-sale px-1.5 py-0.5 text-xs font-bold text-white">−{pct}%</span>}
          {p.tags.includes("new") && <span className="rounded-md bg-ink px-1.5 py-0.5 text-xs font-semibold text-white">Новинка</span>}
        </div>
        {out && <span className="absolute inset-x-2 bottom-2 rounded-md bg-background/90 py-1 text-center text-xs font-medium">Нет в наличии</span>}
        {!out && p.available <= 5 && <span className="absolute bottom-2 left-2 rounded-md bg-background/90 px-1.5 py-0.5 text-xs font-medium text-amber-700">Осталось {p.available} шт.</span>}
      </Link>
      <FavoriteButton productId={p.id} active={fav} className="absolute right-2 top-2 h-9 w-9 rounded-full bg-background/90 text-foreground shadow-sm hover:bg-background" />
      <div className="mt-2.5 flex flex-1 flex-col">
        <div className="flex items-baseline gap-2">
          <span className={cn("text-lg font-bold", pct > 0 ? "text-sale" : "text-ink")}>{money(p.price)}</span>
          {pct > 0 && <span className="text-xs text-muted-foreground line-through">{money(p.originalPrice)}</span>}
        </div>
        <Link to={`/product/${p.id}`} className="mt-0.5 line-clamp-2 text-sm leading-snug hover:text-primary">
          <span className="font-medium">{p.brand}</span> <span className="text-muted-foreground">/</span> {p.title}
        </Link>
        <div className="mt-1"><RatingInline rating={p.rating} count={p.reviewCount} /></div>
        <Button
          size="sm"
          variant={out ? "outline" : "default"}
          className="mt-auto w-full translate-y-0 pt-0 md:mt-2"
          style={{ marginTop: 8 }}
          disabled={out || adding}
          onClick={async () => {
            if (!user) return nav("/login", { state: { from: `/product/${p.id}` } });
            if (user.role !== "customer") return toast.info("Войдите как покупатель, чтобы купить");
            setAdding(true);
            try {
              const d = await catalogApi.product(p.id);
              const avail = d.variants.filter((v) => v.available > 0);
              if (d.variants.length > 1) {
                nav(`/product/${p.id}`);
                toast.info("Сначала выберите размер или цвет");
                return;
              }
              if (!avail.length) throw new Error("Нет в наличии");
              await cartApi.add(p.id, avail[0].id, 1);
              toast.success("Добавлено в корзину", { action: { label: "В корзину", onClick: () => nav("/cart") } });
            } catch (e) {
              toast.error((e as Error).message);
            } finally {
              setAdding(false);
            }
          }}
        >
          {out ? "Нет в наличии" : <><ShoppingCart /> В корзину</>}
        </Button>
      </div>
    </div>
  );
}

export function ProductGrid({ items, className }: { items: ProductCardData[]; className?: string }) {
  const favs = useFavoriteIds();
  return (
    <div className={cn("grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:gap-x-4 lg:grid-cols-4 xl:grid-cols-5", className)}>
      {items.map((p) => <ProductCard key={p.id} p={p} fav={favs.has(p.id)} />)}
    </div>
  );
}

export function ProductRail({ items }: { items: ProductCardData[] }) {
  const favs = useFavoriteIds();
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 scrollbar-none md:gap-4">
      {items.map((p) => (
        <div key={p.id} className="w-[44%] shrink-0 snap-start sm:w-[30%] md:w-[23%] lg:w-[18.4%]">
          <ProductCard p={p} fav={favs.has(p.id)} />
        </div>
      ))}
    </div>
  );
}
