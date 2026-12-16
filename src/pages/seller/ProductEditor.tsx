import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, ImagePlus, Plus, Trash2, Upload, X, ExternalLink, Palette } from "lucide-react";
import { ART_KINDS, ProductImage } from "@/components/ProductArt";
import { ErrorState, FieldError, ListSkeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { sellerApi, type ProductInput, type VariantInput } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import type { ArtKind, ProductSpec } from "@/lib/db/schema";
import { cn, discountPct, money, plural } from "@/lib/utils";
import { AXIS } from "@/lib/db/catalogData";

interface ColorOpt { name: string; hex: string }
const keyOf = (o: Record<string, string>) => Object.entries(o).sort().map(([k, v]) => `${k}=${v}`).join("|");

/** Downscale an uploaded image so it fits comfortably in browser storage. */
function fileToDataUrl(file: File, max = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("Выберите файл изображения"));
    if (file.size > 15 * 1024 * 1024) return reject(new Error("Изображение больше 15 МБ"));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Этот формат изображения не поддерживается"));
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        const ctx = c.getContext("2d")!;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.82));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export default function ProductEditor() {
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  const { data: categories } = useQuery(() => sellerApi.categories(), []);
  const { data: existing, loading, error } = useQuery(() => (id ? sellerApi.product(id) : Promise.resolve(null)), [id]);

  const [form, setForm] = useState({ title: "", brand: "Urban Nest", categoryId: "", description: "", price: "", originalPrice: "", status: "published" as ProductInput["status"], featured: false });
  const [images, setImages] = useState<string[]>([]);
  const [specs, setSpecs] = useState<ProductSpec[]>([{ label: "", value: "" }]);
  const [useColor, setUseColor] = useState(false);
  const [useSize, setUseSize] = useState(false);
  const [colors, setColors] = useState<ColorOpt[]>([]);
  const [sizes, setSizes] = useState<string[]>([]);
  const [variants, setVariants] = useState<VariantInput[]>([{ options: {}, priceDelta: 0, stock: 20 }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [artOpen, setArtOpen] = useState(false);
  const [newColor, setNewColor] = useState<ColorOpt>({ name: "", hex: "#E8452C" });
  const [newSize, setNewSize] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const loadedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!existing || loadedRef.current === existing.product.id) return;
    loadedRef.current = existing.product.id;
    const p = existing.product;
    setForm({ title: p.title, brand: p.brand, categoryId: p.categoryId, description: p.description, price: String(p.price), originalPrice: String(p.originalPrice), status: p.status, featured: p.tags.includes("featured") });
    setImages(p.images);
    setSpecs(p.specs.length ? p.specs : [{ label: "", value: "" }]);
    setUseColor(p.variantAxes.includes(AXIS.color));
    setUseSize(p.variantAxes.includes(AXIS.size));
    const cs: ColorOpt[] = [];
    existing.variants.forEach((v) => v.options[AXIS.color] && !cs.some((c) => c.name === v.options[AXIS.color]) && cs.push({ name: v.options[AXIS.color], hex: v.colorHex ?? "#9CA3AF" }));
    setColors(cs);
    setSizes([...new Set(existing.variants.map((v) => v.options[AXIS.size]).filter(Boolean))]);
    setVariants(existing.variants);
  }, [existing]);

  useEffect(() => {
    if (isNew && categories?.length && !form.categoryId) setForm((f) => ({ ...f, categoryId: categories[0].id }));
  }, [categories, isNew, form.categoryId]);

  // Rebuild variant matrix whenever option lists change, keeping stock of matching combinations
  const axes = useMemo(() => [...(useColor ? [AXIS.color] : []), ...(useSize ? [AXIS.size] : []), ...(variants.some((v) => v.options[AXIS.storage]) ? [AXIS.storage] : [])], [useColor, useSize, variants]);
  function regenerate(nextColors = colors, nextSizes = sizes, c = useColor, s = useSize) {
    const cList: (ColorOpt | null)[] = c && nextColors.length ? nextColors : [null];
    const sList: (string | null)[] = s && nextSizes.length ? nextSizes : [null];
    const storage = [...new Set(variants.map((v) => v.options[AXIS.storage]).filter(Boolean))];
    const stList: (string | null)[] = storage.length ? storage : [null];
    const next: VariantInput[] = [];
    for (const col of cList) for (const sz of sList) for (const st of stList) {
      const options: Record<string, string> = {};
      if (col) options[AXIS.color] = col.name;
      if (sz) options[AXIS.size] = sz;
      if (st) options[AXIS.storage] = st;
      const prev = variants.find((v) => keyOf(v.options) === keyOf(options));
      next.push(prev ? { ...prev, colorHex: col?.hex ?? prev.colorHex } : { options, priceDelta: st ? variants.find((v) => v.options[AXIS.storage] === st)?.priceDelta ?? 0 : 0, stock: 10, colorHex: col?.hex });
    }
    setVariants(next);
  }

  if (error) return <ErrorState error={error} />;
  if (!isNew && (loading || !existing)) return <ListSkeleton rows={6} />;

  const price = Number(form.price);
  const original = Number(form.originalPrice || form.price);
  const pct = discountPct(price, original);
  const reserved = existing?.reserved ?? {};

  const RU_KEYWORDS: [RegExp, ArtKind][] = [
    [/ракетк/, "racket"], [/ракет/, "rocket"], [/ламп|светильник/, "lamp"], [/смартфон|телефон/, "phone"], [/вкладыш|беспроводные наушники-/, "earbuds"], [/наушник/, "headphones"],
    [/умные часы|смарт-часы/, "smartwatch"], [/часы/, "watch"], [/ноутбук/, "laptop"], [/планшет/, "tablet"], [/колонк/, "speaker"], [/камер|фотоаппарат/, "camera"], [/клавиатур/, "keyboard"],
    [/футболк|майк/, "tshirt"], [/худи|толстовк/, "hoodie"], [/куртк|парк|пальто/, "jacket"], [/плать/, "dress"], [/джинс|брюк/, "jeans"], [/свитер|джемпер/, "sweater"],
    [/кроссовк|кеды/, "sneaker"], [/ботин|сапог/, "boot"], [/сандал|шлёпанц/, "sandal"], [/кружк|чашк/, "mug"], [/подушк|наволоч/, "pillow"], [/растени|монстер|цвет(ок|ы)/, "plant"],
    [/кресл|стул/, "chair"], [/свеч/, "candle"], [/полотен/, "towel"], [/чайник/, "kettle"], [/помад/, "lipstick"], [/сыворотк/, "serum"], [/крем/, "cream"], [/дух|парфюм/, "perfume"],
    [/палетк|тени/, "palette"], [/гантел/, "dumbbell"], [/мяч/, "ball"], [/коврик/, "yogamat"], [/бутылк|термос/, "bottle"], [/рюкзак/, "backpack"], [/сумк/, "handbag"], [/очки/, "sunglasses"],
    [/кошел/, "wallet"], [/кепк|бейсболк/, "cap"], [/мишк|медвед|плюш/, "teddy"], [/конструктор|кубик/, "blocks"], [/машинк/, "car"], [/пазл/, "puzzle"],
  ];

  function fallbackArtFor() {
    const cat = categories?.find((c) => c.id === form.categoryId);
    const words = form.title.toLowerCase();
    const byTitle = ART_KINDS.find((k) => words.includes(k)) ?? RU_KEYWORDS.find(([re]) => re.test(words))?.[1];
    const byCat = ({ electronics: "phone", clothing: "tshirt", shoes: "sneaker", home: "lamp", beauty: "serum", sports: "bottle", accessories: "backpack", toys: "blocks" } as Record<string, ArtKind>)[cat?.slug ?? ""];
    return `art:${byTitle ?? byCat ?? "blocks"}:${colors[0]?.hex ?? "#E8452C"}:#1F2937:0`;
  }

  function validate() {
    const e: Record<string, string> = {};
    if (form.title.trim().length < 3) e.title = "Введите название товара (не короче 3 символов)";
    if (!form.categoryId) e.categoryId = "Выберите категорию";
    if (form.description.trim().length < 20) e.description = "Опишите товар хотя бы в 20 символах";
    if (!(price > 0)) e.price = "Укажите цену больше 0";
    if (form.originalPrice && original < price) e.originalPrice = "Должна быть не ниже цены";
    if (useColor && !colors.length) e.variants = "Добавьте хотя бы один цвет или отключите цвета";
    if (useSize && !sizes.length) e.variants = "Добавьте хотя бы один размер или отключите размеры";
    if (variants.some((v) => !Number.isFinite(v.stock) || v.stock < 0)) e.variants = "Остаток должен быть 0 или больше";
    variants.forEach((v) => { if (v.id && reserved[v.id] > v.stock) e.variants = `Остаток не может быть меньше резерва открытых заказов (${reserved[v.id]})`; });
    setErrors(e);
    return !Object.keys(e).length;
  }

  async function save() {
    if (!validate()) {
      toast.error("Исправьте выделенные поля");
      return;
    }
    setSaving(true);
    try {
      const fallbackArt = fallbackArtFor();
      const pid = await sellerApi.saveProduct({
        id, title: form.title, brand: form.brand, categoryId: form.categoryId, description: form.description,
        specs, images: images.length ? images : [fallbackArt], price, originalPrice: original, status: form.status,
        tags: [...(existing?.product.tags.filter((t) => t !== "featured") ?? []), ...(form.featured ? ["featured"] : [])],
        variantAxes: axes, variants,
      });
      toast.success(isNew ? (form.status === "published" ? "Товар опубликован на маркетплейсе" : "Товар сохранён без публикации") : "Изменения сохранены", { action: form.status === "published" ? { label: "Открыть на витрине", onClick: () => nav(`/product/${pid}`) } : undefined });
      nav("/seller/products");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const field = (k: keyof typeof form) => ({ value: String(form[k]), onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value }), "aria-invalid": !!errors[k] });

  return (
    <div className="pb-20">
      <Link to="/seller/products" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Товары</Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{isNew ? "Новый товар" : "Редактирование товара"}</h1>
          {!isNew && <p className="text-sm text-muted-foreground">Изменения появятся на маркетплейсе сразу после сохранения.</p>}
        </div>
        <div className="flex gap-2">
          {!isNew && <Button variant="outline" asChild><Link to={`/product/${id}`}><ExternalLink /> Открыть на витрине</Link></Button>}
          <Button onClick={save} loading={saving}>{isNew ? (form.status === "published" ? "Опубликовать товар" : "Сохранить товар") : "Сохранить изменения"}</Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <section className="space-y-4 rounded-xl border bg-background p-5">
            <h2 className="font-semibold">Основное</h2>
            <div className="space-y-1.5"><Label htmlFor="t">Название товара</Label><Input id="t" placeholder="Например, смартфон Aero X6, 6,7″" {...field("title")} /><FieldError>{errors.title}</FieldError></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="b">Бренд</Label><Input id="b" {...field("brand")} /></div>
              <div className="space-y-1.5">
                <Label>Категория</Label>
                <Select value={form.categoryId} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
                  <SelectTrigger aria-invalid={!!errors.categoryId}><SelectValue placeholder="Выберите" /></SelectTrigger>
                  <SelectContent>{categories?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
                <FieldError>{errors.categoryId}</FieldError>
              </div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="d">Описание</Label><Textarea id="d" rows={5} placeholder="Что это, для кого и чем хорош товар" {...field("description")} /><div className="flex justify-between"><FieldError>{errors.description}</FieldError><span className="ml-auto text-xs text-muted-foreground">{plural(form.description.length, "символ", "символа", "символов")}</span></div></div>
          </section>

          <section className="space-y-4 rounded-xl border bg-background p-5">
            <div className="flex items-center justify-between"><h2 className="font-semibold">Фото</h2><span className="text-xs text-muted-foreground">Первое фото станет обложкой</span></div>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
              {images.map((im, i) => (
                <div key={i} className="group relative aspect-square overflow-hidden rounded-lg border">
                  <ProductImage src={im} alt={`Фото ${i + 1}`} />
                  {i === 0 && <span className="absolute left-1 top-1 rounded bg-ink px-1.5 py-0.5 text-[10px] font-medium text-white">Обложка</span>}
                  <div className="absolute right-1 top-1 flex gap-1">
                    {i > 0 && <button aria-label="Сделать обложкой" className="rounded bg-background/90 px-1.5 text-[10px] font-medium shadow" onClick={() => setImages([im, ...images.filter((_, j) => j !== i)])}>Обложка</button>}
                    <button aria-label="Удалить фото" className="rounded bg-background/90 p-0.5 shadow" onClick={() => setImages(images.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
              {images.length < 8 && (
                <>
                  <button onClick={() => fileRef.current?.click()} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-xs text-muted-foreground hover:border-primary hover:text-primary"><Upload className="h-5 w-5" /> Загрузить</button>
                  <button onClick={() => setArtOpen(true)} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-xs text-muted-foreground hover:border-primary hover:text-primary"><Palette className="h-5 w-5" /> Иллюстрация</button>
                </>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={async (e) => {
                const files = [...(e.target.files ?? [])].slice(0, 8 - images.length);
                e.target.value = "";
                for (const f of files) {
                  try {
                    const url = await fileToDataUrl(f);
                    setImages((imgs) => [...imgs, url]);
                  } catch (err) {
                    toast.error((err as Error).message);
                  }
                }
              }}
            />
            {!images.length && <p className="flex items-center gap-2 text-xs text-muted-foreground"><ImagePlus className="h-4 w-4" /> Загрузите фото (JPG, PNG, WebP) или выберите встроенную иллюстрацию. Без фото будет использована иллюстрация категории.</p>}
          </section>

          <section className="space-y-4 rounded-xl border bg-background p-5">
            <h2 className="font-semibold">Варианты и остатки</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border p-3">
                <label className="flex items-center justify-between text-sm font-medium">Цвета <Switch checked={useColor} onCheckedChange={(v) => { setUseColor(v); regenerate(colors, sizes, v, useSize); }} /></label>
                {useColor && (
                  <div className="mt-3 space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {colors.map((c) => (
                        <span key={c.name} className="inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-1 text-xs">
                          <span className="h-4 w-4 rounded-full border" style={{ background: c.hex }} />{c.name}
                          <button aria-label={`Удалить ${c.name}`} onClick={() => { const n = colors.filter((x) => x.name !== c.name); setColors(n); regenerate(n, sizes); }}><X className="h-3 w-3" /></button>
                        </span>
                      ))}
                    </div>
                    <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const name = newColor.name.trim(); if (!name || colors.some((c) => c.name.toLowerCase() === name.toLowerCase())) return; const n = [...colors, { name, hex: newColor.hex }]; setColors(n); regenerate(n, sizes); setNewColor({ name: "", hex: newColor.hex }); }}>
                      <input type="color" aria-label="Цвет" value={newColor.hex} onChange={(e) => setNewColor({ ...newColor, hex: e.target.value })} className="h-9 w-10 cursor-pointer rounded border bg-transparent" />
                      <Input className="h-9" placeholder="Название цвета" value={newColor.name} onChange={(e) => setNewColor({ ...newColor, name: e.target.value })} />
                      <Button type="submit" size="sm" variant="outline" className="h-9">Добавить</Button>
                    </form>
                  </div>
                )}
              </div>
              <div className="rounded-lg border p-3">
                <label className="flex items-center justify-between text-sm font-medium">Размеры <Switch checked={useSize} onCheckedChange={(v) => { setUseSize(v); regenerate(colors, sizes, useColor, v); }} /></label>
                {useSize && (
                  <div className="mt-3 space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {sizes.map((s) => (
                        <span key={s} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">{s}<button aria-label={`Удалить ${s}`} onClick={() => { const n = sizes.filter((x) => x !== s); setSizes(n); regenerate(colors, n); }}><X className="h-3 w-3" /></button></span>
                      ))}
                    </div>
                    <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const s = newSize.trim(); if (!s || sizes.includes(s)) return; const n = [...sizes, s]; setSizes(n); regenerate(colors, n); setNewSize(""); }}>
                      <Input className="h-9" placeholder="Например, M или 42" value={newSize} onChange={(e) => setNewSize(e.target.value)} />
                      <Button type="submit" size="sm" variant="outline" className="h-9">Добавить</Button>
                    </form>
                    {!sizes.length && <button className="text-xs text-primary hover:underline" onClick={() => { const n = ["XS", "S", "M", "L", "XL"]; setSizes(n); regenerate(colors, n); }}>Добавить XS–XL</button>}
                  </div>
                )}
              </div>
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr><th className="px-3 py-2 text-left font-medium">Вариант</th><th className="px-3 py-2 text-left font-medium">Доплата</th><th className="px-3 py-2 text-left font-medium">Остаток</th><th className="px-3 py-2 text-right font-medium">Резерв</th></tr>
                </thead>
                <tbody>
                  {variants.map((v, i) => (
                    <tr key={keyOf(v.options) || "base"} className="border-t">
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-2">{v.colorHex && <span className="h-4 w-4 rounded-full border" style={{ background: v.colorHex }} />}{Object.values(v.options).join(" · ") || "Стандарт"}</span>
                      </td>
                      <td className="px-3 py-2"><Input className="h-8 w-24" inputMode="decimal" aria-label="Доплата" value={v.priceDelta} onChange={(e) => setVariants(variants.map((x, j) => (j === i ? { ...x, priceDelta: Number(e.target.value.replace(/[^\d.-]/g, "")) || 0 } : x)))} /></td>
                      <td className="px-3 py-2"><Input className={cn("h-8 w-24", v.stock <= 5 && "border-amber-400")} inputMode="numeric" aria-label="Остаток" value={v.stock} onChange={(e) => setVariants(variants.map((x, j) => (j === i ? { ...x, stock: Math.max(0, parseInt(e.target.value.replace(/\D/g, "") || "0", 10)) } : x)))} /></td>
                      <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{v.id ? reserved[v.id] ?? 0 : 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FieldError>{errors.variants}</FieldError>
              <span className="ml-auto text-xs text-muted-foreground">{plural(variants.length, "вариант", "варианта", "вариантов")} · на складе {variants.reduce((a, v) => a + v.stock, 0)} шт.</span>
            </div>
          </section>

          <section className="space-y-3 rounded-xl border bg-background p-5">
            <h2 className="font-semibold">Характеристики</h2>
            {specs.map((s, i) => (
              <div key={i} className="flex gap-2">
                <Input placeholder="Название, например «Материал»" aria-label="Название характеристики" value={s.label} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <Input placeholder="Значение, например «100% хлопок»" aria-label="Значение характеристики" value={s.value} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                <Button variant="ghost" size="icon" aria-label="Удалить характеристику" onClick={() => setSpecs(specs.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => setSpecs([...specs, { label: "", value: "" }])}><Plus /> Добавить характеристику</Button>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="space-y-4 rounded-xl border bg-background p-5">
            <h2 className="font-semibold">Цена</h2>
            <div className="space-y-1.5"><Label htmlFor="pr">Цена, ₪</Label><Input id="pr" inputMode="decimal" placeholder="0.00" {...field("price")} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d.]/g, "") })} /><FieldError>{errors.price}</FieldError></div>
            <div className="space-y-1.5"><Label htmlFor="op">Цена до скидки, ₪</Label><Input id="op" inputMode="decimal" placeholder="Необязательно" {...field("originalPrice")} onChange={(e) => setForm({ ...form, originalPrice: e.target.value.replace(/[^\d.]/g, "") })} /><FieldError>{errors.originalPrice}</FieldError></div>
            {price > 0 && (
              <div className="rounded-lg bg-muted p-3 text-sm">
                <p className="text-muted-foreground">Покупатели увидят</p>
                <p className="mt-1"><span className={cn("text-xl font-bold", pct > 0 && "text-sale")}>{money(price)}</span>{pct > 0 && <><span className="ml-2 text-muted-foreground line-through">{money(original)}</span> <Badge tone="sale" className="ml-1">−{pct}%</Badge></>}</p>
              </div>
            )}
          </section>
          <section className="space-y-4 rounded-xl border bg-background p-5">
            <h2 className="font-semibold">Видимость</h2>
            <label className="flex items-center justify-between gap-3 text-sm"><span><span className="block font-medium">Опубликован</span><span className="text-xs text-muted-foreground">Виден и доступен для покупки на маркетплейсе</span></span><Switch checked={form.status === "published"} onCheckedChange={(v) => setForm({ ...form, status: v ? "published" : "draft" })} /></label>
            <label className="flex items-center justify-between gap-3 text-sm"><span><span className="block font-medium">Выбор редакции</span><span className="text-xs text-muted-foreground">Показывать в подборке на главной</span></span><Switch checked={form.featured} onCheckedChange={(v) => setForm({ ...form, featured: v })} /></label>
            {form.status === "archived" && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Товар в архиве. Включите «Опубликован», чтобы вернуть его.</p>}
          </section>
          <section className="overflow-hidden rounded-xl border bg-background">
            <div className="aspect-[4/3] bg-muted"><ProductImage src={images[0] ?? fallbackArtFor()} alt="Предпросмотр" /></div>
            <div className="p-4"><p className="text-xs text-muted-foreground">Так выглядит карточка</p><p className="line-clamp-2 text-sm font-medium">{form.title || "Название товара"}</p><p className="font-bold">{price > 0 ? money(price) : "—"}</p></div>
          </section>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 p-3 backdrop-blur lg:left-[248px]">
        <div className="mx-auto flex max-w-[1280px] items-center justify-end gap-2 px-2">
          <Button variant="outline" onClick={() => nav("/seller/products")}>Отмена</Button>
          <Button onClick={save} loading={saving}>{isNew ? (form.status === "published" ? "Опубликовать товар" : "Сохранить товар") : "Сохранить изменения"}</Button>
        </div>
      </div>

      <ArtPicker open={artOpen} onOpenChange={setArtOpen} defaultHex={colors[0]?.hex ?? "#E8452C"} onPick={(src) => setImages((imgs) => [...imgs, src])} />
    </div>
  );
}

function ArtPicker({ open, onOpenChange, onPick, defaultHex }: { open: boolean; onOpenChange: (o: boolean) => void; onPick: (src: string) => void; defaultHex: string }) {
  const [kind, setKind] = useState<ArtKind>("phone");
  const [main, setMain] = useState(defaultHex);
  const [accent, setAccent] = useState("#1F2937");
  const [view, setView] = useState(0);
  const src = `art:${kind}:${main.toUpperCase()}:${accent.toUpperCase()}:${view}`;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Встроенная иллюстрация</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
          <div className="grid max-h-[320px] grid-cols-5 gap-2 overflow-y-auto pr-1 sm:grid-cols-6">
            {ART_KINDS.map((k) => (
              <button key={k} onClick={() => setKind(k)} aria-label={k} aria-pressed={kind === k} className={cn("aspect-square overflow-hidden rounded-lg border-2", kind === k ? "border-primary" : "border-transparent")}>
                <ProductImage src={`art:${k}:${main}:${accent}:0`} alt={k} />
              </button>
            ))}
          </div>
          <div className="space-y-3">
            <div className="aspect-square overflow-hidden rounded-xl border"><ProductImage src={src} alt="Предпросмотр" /></div>
            <div className="flex items-center gap-2 text-sm"><input type="color" aria-label="Основной цвет" value={main} onChange={(e) => setMain(e.target.value)} className="h-8 w-10 rounded border" /> Основной <input type="color" aria-label="Акцентный цвет" value={accent} onChange={(e) => setAccent(e.target.value)} className="ml-2 h-8 w-10 rounded border" /> Акцент</div>
            <div className="flex gap-1">{[0, 1, 2].map((v) => <Button key={v} size="sm" variant={view === v ? "default" : "outline"} onClick={() => setView(v)}>Ракурс {v + 1}</Button>)}</div>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button><Button onClick={() => { onPick(src); onOpenChange(false); }}>Добавить фото</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
