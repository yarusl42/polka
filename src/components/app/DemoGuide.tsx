import { useNavigate } from "react-router-dom";
import { Check, Compass, X, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { guideApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/db/schema";
import { ROLE_META, switchTo } from "./RoleSwitcher";

type Progress = Awaited<ReturnType<typeof guideApi.progress>>;

interface Step {
  n: number[];
  title: string;
  hint: string;
  role: Role;
  path: (p: Progress) => string;
  done: (p: Progress) => boolean;
}

const STEPS: Step[] = [
  { n: [1, 2], title: "Продавец создаёт и публикует товар", hint: "Заполните карточку товара, оставьте статус «Опубликован» и сохраните.", role: "seller", path: () => "/seller/products/new", done: (p) => p.productPublished },
  { n: [3, 4, 5], title: "Покупатель находит товар и кладёт в корзину", hint: "Найдите товар поиском или отсортируйте по новизне, откройте карточку и добавьте в корзину.", role: "customer", path: (p) => (p.productId ? `/catalog?q=${encodeURIComponent((p.productTitle ?? "").split(" ").slice(0, 2).join(" "))}` : "/catalog?sort=newest"), done: (p) => p.inCart || p.stage >= 0 },
  { n: [6], title: "Покупатель оформляет и оплачивает заказ", hint: "Выберите пункт «Центральный рынок», карту и подтвердите оплату.", role: "customer", path: () => "/cart", done: (p) => p.stage >= 0 },
  { n: [7, 8], title: "Продавец подтверждает, упаковывает и отправляет", hint: "Откройте новый заказ и по очереди нажмите три кнопки действий.", role: "seller", path: (p) => (p.orderId ? `/seller/orders/${p.orderId}` : "/seller/orders"), done: (p) => p.stage >= 3 },
  { n: [9, 10], title: "Пункт выдачи принимает посылку", hint: "Найдите посылку во «Входящих» и нажмите «Принять».", role: "pickup", path: () => "/pickup/incoming", done: (p) => p.stage >= 4 },
  { n: [11, 12], title: "Покупатель видит код получения", hint: "Заказ готов к выдаче, у него есть шестизначный код.", role: "customer", path: (p) => (p.orderId ? `/account/orders/${p.orderId}` : "/account/orders"), done: (p) => p.stage >= 5 },
  { n: [13, 14], title: "Оператор вводит код и выдаёт заказ", hint: "Введите код на экране «Выдача заказа» и подтвердите выдачу.", role: "pickup", path: () => "/pickup/issue", done: (p) => p.stage >= 5 },
  { n: [15, 16], title: "Покупатель смотрит завершённый заказ и оставляет отзыв", hint: "Откройте заказ и нажмите «Оставить отзыв».", role: "customer", path: (p) => (p.orderId ? `/account/orders/${p.orderId}` : "/account/orders"), done: (p) => p.reviewed },
];

export function DemoGuide() {
  const { data: p } = useQuery(() => guideApi.progress(), []);
  const nav = useNavigate();
  if (!p || !p.role) return null;
  const currentIdx = STEPS.findIndex((s) => !s.done(p));
  const doneCount = currentIdx === -1 ? STEPS.length : currentIdx;

  if (!p.open) {
    return (
      <button
        onClick={() => guideApi.set({ open: true })}
        className="fixed bottom-[132px] left-3 z-40 flex items-center gap-2 rounded-full bg-ink py-2 pl-3 pr-4 text-sm font-medium text-white shadow-lg transition-transform hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:bottom-4 md:left-4"
      >
        <Compass className="h-4 w-4" /> Демо-тур
        <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs tabular-nums">{doneCount}/{STEPS.length}</span>
      </button>
    );
  }
  return (
    <aside className="fixed inset-x-2 bottom-16 z-40 max-h-[70vh] overflow-y-auto rounded-2xl border bg-background shadow-2xl md:inset-x-auto md:bottom-4 md:left-4 md:w-[380px]" aria-label="Демо-тур для инвесторов">
      <div className="sticky top-0 flex items-center justify-between border-b bg-background px-4 py-3">
        <div>
          <p className="font-semibold">Демо-тур для инвесторов</p>
          <p className="text-xs text-muted-foreground">Один заказ через все три роли · выполнено {doneCount} из {STEPS.length}</p>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Свернуть тур" onClick={() => guideApi.set({ open: false })}>
          <X />
        </Button>
      </div>
      <div className="h-1 bg-muted">
        <div className="h-1 bg-primary transition-all" style={{ width: `${(doneCount / STEPS.length) * 100}%` }} />
      </div>
      <ol className="p-2">
        {STEPS.map((s, i) => {
          const done = s.done(p);
          const current = i === currentIdx;
          const M = ROLE_META[s.role];
          return (
            <li key={i} className={cn("rounded-xl p-3", current && "bg-muted")}>
              <div className="flex gap-3">
                <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", done ? "bg-success text-white" : current ? "bg-primary text-white" : "bg-muted text-muted-foreground")}>
                  {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm", current ? "font-semibold" : done ? "text-muted-foreground" : "font-medium")}>{s.title}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: M.color }} /> {M.label} · шаги сценария {s.n.join(", ")}
                  </p>
                  {current && (
                    <>
                      <p className="mt-2 text-xs text-muted-foreground">{s.hint}</p>
                      {i >= 5 && p.pickupCode && p.stage >= 4 && <p className="mt-2 text-xs">Код получения для {p.orderNumber}: <span className="font-mono font-semibold">{p.pickupCode}</span></p>}
                      <Button
                        size="sm"
                        className="mt-3"
                        onClick={async () => {
                          if (p.role !== s.role) await switchTo(s.role, nav, s.path(p));
                          else nav(s.path(p));
                        }}
                      >
                        {p.role !== s.role ? `Войти как ${M.label.toLowerCase()} и перейти` : "Перейти"} <ArrowRight />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
        {currentIdx === -1 && (
          <li className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
            Полный цикл пройден: товар, заказ, доставка, выдача и отзыв прошли через одну общую базу данных.
          </li>
        )}
      </ol>
    </aside>
  );
}
