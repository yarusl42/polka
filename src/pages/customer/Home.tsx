import { Link } from "react-router-dom";
import { ArrowRight, BadgePercent, MapPin, RotateCcw, ShieldCheck } from "lucide-react";
import { ProductArt } from "@/components/ProductArt";
import { ProductRail, ProductGrid } from "@/components/ProductCard";
import { ErrorState, GridSkeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { catalogApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";

const CAT_ART: Record<string, string> = {
  electronics: "art:headphones:#1F2937:#60A5FA:0",
  clothing: "art:hoodie:#E8452C:#FDE68A:0",
  shoes: "art:sneaker:#F9FAFB:#1B998B:0",
  home: "art:lamp:#F5F5F4:#F4A300:0",
  beauty: "art:serum:#FBCFE8:#C2185B:0",
  sports: "art:dumbbell:#1F2937:#F4A300:0",
  accessories: "art:backpack:#374151:#F4A300:0",
  toys: "art:teddy:#B5651D:#FDE68A:0",
};

function Section({ title, link, children }: { title: string; link?: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-4 flex items-end justify-between gap-4">
        <h2 className="text-xl font-bold text-ink md:text-2xl">{title}</h2>
        {link && <Link to={link} className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">Смотреть все <ArrowRight className="h-4 w-4" /></Link>}
      </div>
      {children}
    </section>
  );
}

export default function HomePage() {
  const { data, loading, error, refetch } = useQuery(() => catalogApi.home(), []);
  return (
    <div className="container pt-4 md:pt-6">
      <div className="grid gap-3 md:grid-cols-3">
        <Link to="/catalog?category=clothing&onSale=1" className="group relative col-span-2 flex min-h-[200px] overflow-hidden rounded-2xl bg-primary text-white md:min-h-[300px]">
          <div className="relative z-10 flex max-w-[60%] flex-col justify-center p-6 md:p-10">
            <span className="text-sm font-medium text-white/80">Зимняя распродажа · до воскресенья</span>
            <span className="mt-2 text-3xl font-bold leading-[1.05] md:text-5xl">Скидки до 40% на верхнюю одежду</span>
            <span className="mt-4 inline-flex w-fit items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-primary">К распродаже <ArrowRight className="h-4 w-4" /></span>
          </div>
          <div className="absolute -right-6 bottom-0 top-0 w-[52%] md:w-[45%]">
            <ProductArt src="art:jacket:#2B59C3:#F4A300:1" className="h-full w-full transition-transform duration-500 group-hover:scale-105" />
          </div>
        </Link>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-1">
          <Link to="/catalog?category=electronics" className="group relative flex min-h-[140px] overflow-hidden rounded-2xl bg-ink text-white">
            <div className="relative z-10 flex max-w-[62%] flex-col justify-end p-4 md:p-5">
              <span className="text-xs text-white/70">Техника нового сезона</span>
              <span className="text-lg font-bold leading-tight md:text-xl">Умные часы от 659 ₪</span>
            </div>
            <div className="absolute -right-2 bottom-0 top-0 w-[50%]"><ProductArt bare src="art:smartwatch:#F4A300:#22C55E:0" /></div>
          </Link>
          <Link to="/catalog?category=beauty" className="group relative flex min-h-[140px] overflow-hidden rounded-2xl bg-[#FCE7F3] text-ink">
            <div className="relative z-10 flex max-w-[62%] flex-col justify-end p-4 md:p-5">
              <span className="text-xs text-ink/60">Glow Theory</span>
              <span className="text-lg font-bold leading-tight md:text-xl">Хиты ухода за кожей</span>
            </div>
            <div className="absolute -right-2 bottom-0 top-0 w-[50%]"><ProductArt bare src="art:serum:#BFDBFE:#C2185B:2" /></div>
          </Link>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 rounded-2xl bg-muted/70 p-3 text-sm sm:grid-cols-3">
        {[
          [MapPin, "Бесплатная доставка в 4 пункта Polka", "Получение через 2–3 дня по шестизначному коду"],
          [RotateCcw, "Возврат в течение 14 дней на стойке", "Деньги вернутся на карту"],
          [ShieldCheck, "Безопасная оплата онлайн", "Деньги удерживаются до получения заказа"],
        ].map(([Icon, t, s]) => {
          const I = Icon as React.ComponentType<{ className?: string }>;
          return (
            <div key={t as string} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
              <I className="h-5 w-5 shrink-0 text-primary" />
              <div><p className="font-medium">{t as string}</p><p className="text-xs text-muted-foreground">{s as string}</p></div>
            </div>
          );
        })}
      </div>

      <Section title="Категории">
        <div className="grid grid-cols-4 gap-2 sm:gap-3 lg:grid-cols-8">
          {(data?.categories ?? []).map((c) => (
            <Link key={c.id} to={`/catalog?category=${c.slug}`} className="group flex flex-col items-center gap-2 text-center">
              <span className="aspect-square w-full overflow-hidden rounded-2xl"><ProductArt src={CAT_ART[c.slug]} className="transition-transform duration-300 group-hover:scale-105" /></span>
              <span className="text-xs font-medium sm:text-sm">{c.name}</span>
            </Link>
          ))}
        </div>
      </Section>

      {error && <ErrorState className="mt-10" error={error} onRetry={refetch} />}
      {loading && <div className="mt-10"><GridSkeleton count={5} /></div>}
      {data && (
        <>
          <Section title="Выбор редакции" link="/catalog?tag=featured"><ProductRail items={data.featured} /></Section>
          <section className="mt-10 flex flex-col items-start justify-between gap-4 overflow-hidden rounded-2xl bg-[#FEF3C7] p-6 md:flex-row md:items-center md:p-8">
            <div className="flex items-center gap-4">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-ink text-white"><BadgePercent className="h-6 w-6" /></span>
              <div>
                <p className="text-xl font-bold text-ink">Скидки дня</p>
                <p className="text-sm text-ink/70">Скидки от продавцов, обновляются вместе с остатками.</p>
              </div>
            </div>
            <Button asChild variant="ink"><Link to="/catalog?onSale=1&sort=discount">Все скидки</Link></Button>
          </section>
          <Section title="Самые большие скидки" link="/catalog?onSale=1&sort=discount"><ProductRail items={data.deals} /></Section>
          <Section title="Популярное сейчас" link="/catalog?sort=popular"><ProductRail items={data.popular} /></Section>
          <Section title="Новинки" link="/catalog?sort=newest"><ProductRail items={data.fresh} /></Section>
          <Section title="Рекомендуем вам"><ProductGrid items={data.recommended} /></Section>
        </>
      )}
    </div>
  );
}
