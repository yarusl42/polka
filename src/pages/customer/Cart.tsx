import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ShoppingCart, Trash2 } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { ConfirmAction, EmptyState, ErrorState, ListSkeleton, QtyStepper } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cartApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, money, plural } from "@/lib/utils";

async function safe(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    toast.error((e as Error).message);
  }
}

export default function CartPage() {
  const { data: lines, loading, error, refetch } = useQuery(() => cartApi.get(), []);
  const nav = useNavigate();
  if (error) return <div className="container py-8"><ErrorState error={error} onRetry={refetch} /></div>;
  if (loading || !lines) return <div className="container py-8"><ListSkeleton rows={4} /></div>;
  if (!lines.length)
    return (
      <div className="container py-10">
        <EmptyState icon={ShoppingCart} title="Корзина пуста" description="Загляните в каталог и добавьте понравившиеся товары." action={<Button asChild><Link to="/catalog">Перейти в каталог</Link></Button>} />
      </div>
    );

  const buyable = lines.filter((l) => !l.unavailable && l.qty <= l.available);
  const selected = buyable.filter((l) => l.selected);
  const allSelected = buyable.length > 0 && selected.length === buyable.length;
  const original = selected.reduce((a, l) => a + l.originalPrice * l.qty, 0);
  const total = selected.reduce((a, l) => a + l.price * l.qty, 0);
  const count = selected.reduce((a, l) => a + l.qty, 0);

  return (
    <div className="container py-6">
      <h1 className="text-2xl font-bold text-ink md:text-3xl">Корзина <span className="text-lg font-medium text-muted-foreground">{plural(lines.reduce((a, l) => a + l.qty, 0), "товар", "товара", "товаров")}</span></h1>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border px-4 py-3">
            <label className="flex items-center gap-3 text-sm font-medium">
              <Checkbox checked={allSelected ? true : selected.length ? "indeterminate" : false} onCheckedChange={(v) => safe(cartApi.setSelected(buyable.map((l) => l.id), !!v))} />
              Выбрать все
            </label>
            <ConfirmAction
              trigger={<Button variant="ghost" size="sm" disabled={!lines.some((l) => l.selected)} className="text-destructive hover:text-destructive"><Trash2 /> Удалить выбранные</Button>}
              title="Удалить выбранные товары?"
              description="Они будут удалены из корзины. Вы сможете снова добавить их из каталога."
              confirmLabel="Удалить"
              destructive
              onConfirm={() => safe(cartApi.remove(lines.filter((l) => l.selected).map((l) => l.id)))}
            />
          </div>
          {lines.map((l) => {
            const blocked = l.unavailable || l.qty > l.available;
            return (
              <div key={l.id} className={cn("flex gap-3 rounded-xl border p-3 sm:gap-4 sm:p-4", blocked && "bg-muted/40")}>
                <Checkbox className="mt-1" aria-label={`Выбрать ${l.title}`} checked={l.selected && !blocked} disabled={blocked} onCheckedChange={(v) => safe(cartApi.setSelected([l.id], !!v))} />
                <Link to={`/product/${l.productId}`} className="h-24 w-20 shrink-0 overflow-hidden rounded-lg sm:h-28 sm:w-24"><ProductImage src={l.image} alt={l.title} /></Link>
                <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <Link to={`/product/${l.productId}`} className="line-clamp-2 text-sm font-medium hover:text-primary">{l.title}</Link>
                    <p className="text-xs text-muted-foreground">Продавец: {l.sellerName}</p>
                    {l.variantChoices.length > 1 && (
                      <Select value={l.variantId} onValueChange={(v) => safe(cartApi.setVariant(l.id, v))}>
                        <SelectTrigger className="h-8 w-auto max-w-[240px] text-xs" aria-label="Вариант"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {l.variantChoices.map((v) => <SelectItem key={v.id} value={v.id} disabled={v.available === 0}>{v.label}{v.available === 0 ? " · нет в наличии" : ""}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                    {l.unavailable && <p className="text-xs font-medium text-destructive">{l.available === 0 ? "Нет в наличии" : "Больше не продаётся"}</p>}
                    {!l.unavailable && l.qty > l.available && <p className="text-xs font-medium text-destructive">Доступно только {l.available} шт., уменьшите количество</p>}
                    <div className="flex items-center gap-2 pt-1">
                      <QtyStepper size="sm" value={l.qty} max={Math.max(l.qty, l.available)} onChange={(n) => safe(cartApi.setQty(l.id, Math.min(n, Math.max(1, l.available))))} disabled={l.unavailable} />
                      <ConfirmAction
                        trigger={<Button variant="ghost" size="icon-sm" aria-label={`Удалить ${l.title}`}><Trash2 /></Button>}
                        title="Удалить товар?"
                        description={l.title}
                        confirmLabel="Удалить"
                        destructive
                        onConfirm={() => safe(cartApi.remove([l.id]))}
                      />
                    </div>
                  </div>
                  <div className="shrink-0 sm:text-right">
                    <p className={cn("text-lg font-bold", l.originalPrice > l.price ? "text-sale" : "text-ink")}>{money(l.price * l.qty)}</p>
                    {l.originalPrice > l.price && <p className="text-xs text-muted-foreground line-through">{money(l.originalPrice * l.qty)}</p>}
                    {l.qty > 1 && <p className="text-xs text-muted-foreground">{money(l.price)} за шт.</p>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <aside>
          <div className="sticky top-32 space-y-4 rounded-2xl border p-5">
            <Button size="lg" className="w-full" disabled={!selected.length} onClick={() => nav(`/checkout?lines=${selected.map((l) => l.id).join(",")}`)}>Перейти к оформлению</Button>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Товары ({count})</span><span>{money(original)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Скидка</span><span className="text-sale">−{money(original - total)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Доставка в пункт выдачи</span><span className="text-success">Бесплатно</span></div>
            </div>
            <div className="flex items-end justify-between border-t pt-3"><span className="font-semibold">Итого</span><span className="text-2xl font-bold text-ink">{money(total)}</span></div>
            {!selected.length && <p className="text-center text-xs text-muted-foreground">Выберите товары для оформления</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
