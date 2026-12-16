import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Archive, Eye, EyeOff, MoreHorizontal, Package, Pencil, Plus, Search, ExternalLink } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { ConfirmAction, EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { sellerApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import type { Product } from "@/lib/types";
import { cn, discountPct, money } from "@/lib/utils";
import { categoryName } from "@/lib/categories";
import { catalogApi } from "@/lib/api";
import { t } from "@/i18n";

const STATUS_TONE = { published: "success", draft: "neutral", archived: "danger" } as const;

export default function SellerProducts() {
  const { data, loading, error, refetch } = useQuery(() => sellerApi.products(), []);
  const { data: categories } = useQuery(() => catalogApi.categories(), []);
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("active");
  const [cat, setCat] = useState("all");
  const [stock, setStock] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);

  const rows = useMemo(() => (data ?? []).filter((p) => {
    if (q && !`${p.title} ${p.brand}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (status === "active" ? p.status === "archived" : status !== "all" && p.status !== status) return false;
    if (cat !== "all" && p.categoryId !== cat) return false;
    if (stock === "low" && !p.lowStock) return false;
    if (stock === "out" && p.available > 0) return false;
    return true;
  }), [data, q, status, cat, stock]);

  async function setStatusFor(ids: string[], s: Product["status"]) {
    try {
      await sellerApi.setStatus(ids, s);
      toast.success(t("seller.products.other", { value: s === "published" ? t("seller.products.published") : s === "draft" ? t("seller.products.unpublished") : t("seller.products.archived"), length: ids.length }));
      setSelected([]);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const counts = { all: data?.length ?? 0, published: data?.filter((p) => p.status === "published").length ?? 0, low: data?.filter((p) => p.lowStock).length ?? 0 };
  const allChecked = rows.length > 0 && rows.every((r) => selected.includes(r.id));

  return (
    <div>
      <PageHeader title={t("seller.products.products")} description={t("seller.products.publishedRunningLow", { published: counts.published, all: counts.all, low: counts.low })} actions={<Button asChild><Link to="/seller/products/new"><Plus /> {" "}{t("seller.products.newProduct")}</Link></Button>} />
      <div className="rounded-xl border bg-background">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("seller.products.searchNameBrand")} className="ps-9" aria-label={t("seller.products.productSearch")} />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-[150px]" aria-label={t("seller.products.status")}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="active">{t("seller.products.allActive")}</SelectItem><SelectItem value="published">{t("seller.products.published2")}</SelectItem><SelectItem value="draft">{t("seller.products.unpublished2")}</SelectItem><SelectItem value="archived">{t("seller.products.archive")}</SelectItem><SelectItem value="all">{t("seller.products.all")}</SelectItem></SelectContent>
          </Select>
          <Select value={cat} onValueChange={setCat}>
            <SelectTrigger className="w-[170px]" aria-label={t("seller.products.category")}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">{t("seller.products.allCategories")}</SelectItem>{categories?.map((c) => <SelectItem key={c.id} value={c.id}>{categoryName(c.slug)}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={stock} onValueChange={setStock}>
            <SelectTrigger className="w-[140px]" aria-label={t("seller.products.stock")}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">{t("seller.products.anyStock")}</SelectItem><SelectItem value="low">{t("seller.products.runningLow")}</SelectItem><SelectItem value="out">{t("seller.products.outStock")}</SelectItem></SelectContent>
          </Select>
        </div>
        {selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-muted/50 px-3 py-2 text-sm">
            <span className="font-medium">{t("seller.products.selected", { length: selected.length })}</span>
            <Button size="sm" variant="outline" onClick={() => setStatusFor(selected, "published")}><Eye /> {" "}{t("seller.products.publish")}</Button>
            <Button size="sm" variant="outline" onClick={() => setStatusFor(selected, "draft")}><EyeOff /> {" "}{t("seller.products.unpublish")}</Button>
            <ConfirmAction trigger={<Button size="sm" variant="outline" className="text-destructive"><Archive /> {" "}{t("seller.products.archive2")}</Button>} title={t("seller.products.archiveOther", { length: selected.length })} description={t("seller.products.archivedProductsHiddenMarketplace")} destructive confirmLabel={t("seller.products.archive2")} onConfirm={() => setStatusFor(selected, "archived")} />
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>{t("seller.products.reset")}</Button>
          </div>
        )}
        {error && <div className="p-4"><ErrorState error={error} onRetry={refetch} /></div>}
        {loading && <div className="p-4"><ListSkeleton rows={6} /></div>}
        {data && !rows.length && <div className="p-4"><EmptyState icon={Package} title={t("seller.products.noProductsFound")} description={t("seller.products.changeFiltersCreateNew")} action={<Button asChild variant="outline"><Link to="/seller/products/new">{t("seller.products.newProduct")}</Link></Button>} /></div>}
        {rows.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10"><Checkbox aria-label={t("seller.products.selectAll")} checked={allChecked ? true : selected.length ? "indeterminate" : false} onCheckedChange={(v) => setSelected(v ? rows.map((r) => r.id) : [])} /></TableHead>
                <TableHead>{t("seller.products.product")}</TableHead>
                <TableHead>{t("seller.products.status")}</TableHead>
                <TableHead className="text-end">{t("seller.products.price")}</TableHead>
                <TableHead className="text-end">{t("seller.products.available")}</TableHead>
                <TableHead className="hidden text-end md:table-cell">{t("seller.products.reserved")}</TableHead>
                <TableHead className="hidden text-end lg:table-cell">{t("seller.products.sold")}</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.id} data-state={selected.includes(p.id) ? "selected" : undefined} className="cursor-pointer" onClick={() => nav(`/seller/products/${p.id}`)}>
                  <TableCell onClick={(e) => e.stopPropagation()}><Checkbox aria-label={t("seller.products.select", { title: p.title })} checked={selected.includes(p.id)} onCheckedChange={(v) => setSelected((s) => (v ? [...s, p.id] : s.filter((x) => x !== p.id)))} /></TableCell>
                  <TableCell>
                    <div className="flex min-w-[220px] items-center gap-3">
                      <span className="h-11 w-11 shrink-0 overflow-hidden rounded-md"><ProductImage src={p.image} alt="" /></span>
                      <div className="min-w-0"><p className="line-clamp-1 font-medium">{p.title}</p><p className="text-xs text-muted-foreground">{categoryName(p.categoryId)} · {t("seller.products.other2", { count: p.variantsCount })}</p></div>
                    </div>
                  </TableCell>
                  <TableCell>
                    {p.blockedAt ? (
                      <Badge tone="danger" dot title={p.blockReason}>{t("moderation.blockedByPolka")}</Badge>
                    ) : (
                      <Badge tone={STATUS_TONE[p.status]} dot>{({ published: t("seller.products.published3"), draft: t("seller.products.notPublished"), archived: t("seller.products.archived2") } as Record<string, string>)[p.status] ?? p.status}</Badge>
                    )}
                    {p.blockReason && <p className="mt-1 max-w-[220px] text-xs text-muted-foreground">{p.blockReason}</p>}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    <span className="font-medium">{money(p.price)}</span>
                    {discountPct(p.price, p.originalPrice) > 0 && <span className="block text-xs text-sale">−{discountPct(p.price, p.originalPrice)}%</span>}
                  </TableCell>
                  <TableCell className={cn("text-end tabular-nums", p.available <= 0 ? "font-semibold text-destructive" : p.lowStock ? "font-semibold text-amber-700" : "")}>{p.available}{p.lowStock && p.available > 0 && <span className="block text-[11px] font-normal">{t("seller.products.lowVariant")}</span>}</TableCell>
                  <TableCell className="hidden text-end tabular-nums text-muted-foreground md:table-cell">{p.reserved}</TableCell>
                  <TableCell className="hidden text-end tabular-nums text-muted-foreground lg:table-cell">{p.sold.toLocaleString()}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={t("seller.products.actions", { title: p.title })}><MoreHorizontal /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => nav(`/seller/products/${p.id}`)}><Pencil /> {" "}{t("seller.products.edit")}</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => nav(`/product/${p.id}`)}><ExternalLink /> {" "}{t("seller.products.viewStorefront")}</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {p.status !== "published" && <DropdownMenuItem onSelect={() => setStatusFor([p.id], "published")}><Eye /> {p.status === "archived" ? t("seller.products.restorePublish") : t("seller.products.publish")}</DropdownMenuItem>}
                        {p.status === "published" && <DropdownMenuItem onSelect={() => setStatusFor([p.id], "draft")}><EyeOff /> {" "}{t("seller.products.unpublish")}</DropdownMenuItem>}
                        {p.status !== "archived" && <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setStatusFor([p.id], "archived")}><Archive /> {" "}{t("seller.products.archive2")}</DropdownMenuItem>}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
