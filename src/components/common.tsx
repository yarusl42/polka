import * as React from "react";
import { AlertTriangle, Check, Minus, PackageOpen, Plus, Star } from "lucide-react";
import { Badge } from "./ui/badge";
import { Button, type ButtonProps } from "./ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "./ui/alert-dialog";
import { Skeleton } from "./ui/skeleton";
import { cn, discountPct, fmtDate, money, plural } from "@/lib/utils";
import { RETURN_LABEL, RETURN_TONE, STATUS_LABEL, STATUS_TONE } from "@/lib/orderLogic";
import type { OrderEvent, OrderStatus, ReturnStatus } from "@/lib/db/schema";

export function Logo({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-bold tracking-tight", className)}>
      <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="9" fill="hsl(var(--primary))" />
        <rect x="7" y="9" width="7" height="7" rx="2" fill="#fff" />
        <rect x="17" y="7" width="8" height="9" rx="2" fill="#fff" opacity=".85" />
        <rect x="6" y="19" width="20" height="3" rx="1.5" fill="#fff" />
        <rect x="9" y="22" width="2.5" height="4" rx="1" fill="#fff" />
        <rect x="20.5" y="22" width="2.5" height="4" rx="1" fill="#fff" />
      </svg>
      <span className={cn("text-xl", inverted ? "text-white" : "text-ink")}>polka</span>
    </span>
  );
}

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  return (
    <Badge tone={STATUS_TONE[status]} dot className={className}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function ReturnBadge({ status }: { status: ReturnStatus }) {
  return (
    <Badge tone={RETURN_TONE[status]} dot>
      {RETURN_LABEL[status]}
    </Badge>
  );
}

export function Price({ price, original, size = "md", className }: { price: number; original?: number; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  const pct = original ? discountPct(price, original) : 0;
  return (
    <div className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-0.5", className)}>
      <span className={cn("font-bold text-ink", { sm: "text-sm", md: "text-lg", lg: "text-2xl", xl: "text-3xl" }[size], pct > 0 && "text-sale")}>{money(price)}</span>
      {pct > 0 && original && <span className={cn("text-muted-foreground line-through", size === "sm" ? "text-xs" : "text-sm")}>{money(original)}</span>}
    </div>
  );
}

export function Stars({ value, size = 14, className }: { value: number; size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-label={`${value} из 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} style={{ width: size, height: size }} className={i <= Math.round(value) ? "fill-amber-400 text-amber-400" : "fill-muted text-muted"} />
      ))}
    </span>
  );
}

export function RatingInline({ rating, count }: { rating: number; count: number }) {
  if (!count) return <span className="text-xs text-muted-foreground">Пока нет отзывов</span>;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
      <span className="font-medium text-foreground">{rating.toFixed(1)}</span>
      <span>· {plural(count, "отзыв", "отзыва", "отзывов")}</span>
    </span>
  );
}

export function EmptyState({ icon: Icon = PackageOpen, title, description, action, className }: { icon?: React.ComponentType<{ className?: string }>; title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-14 text-center", className)}>
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-muted">
        <Icon className="h-7 w-7 text-muted-foreground" />
      </div>
      <p className="font-semibold">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: Error; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center rounded-xl border border-destructive/30 bg-destructive/5 px-6 py-12 text-center", className)}>
      <AlertTriangle className="mb-3 h-8 w-8 text-destructive" />
      <p className="font-semibold">Что-то пошло не так</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{error.message}</p>
      {onRetry && (
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          Повторить
        </Button>
      )}
    </div>
  );
}

export function PageHeader({ title, description, actions, className }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, delta, icon: Icon, tone = "default", className, onClick }: {
  label: string; value: React.ReactNode; hint?: React.ReactNode; delta?: number | null; icon?: React.ComponentType<{ className?: string }>; tone?: "default" | "warning" | "danger" | "brand" | "success"; className?: string; onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp onClick={onClick} className={cn("rounded-xl border bg-card p-4 text-left", onClick && "transition-colors hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{label}</span>
        {Icon && (
          <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", { default: "bg-muted text-foreground", warning: "bg-amber-50 text-amber-700", danger: "bg-red-50 text-red-700", brand: "bg-primary/10 text-primary", success: "bg-emerald-50 text-emerald-700" }[tone])}>
            <Icon className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className="mt-2 text-2xl font-bold tracking-tight text-ink">{value}</div>
      <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
        {delta != null && Number.isFinite(delta) && (
          <span className={cn("font-medium", delta >= 0 ? "text-emerald-700" : "text-red-700")}>
            {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(0)}%
          </span>
        )}
        {hint}
      </div>
    </Comp>
  );
}

export function ConfirmAction({ trigger, title, description, confirmLabel = "Подтвердить", destructive, onConfirm, children }: {
  trigger: React.ReactNode; title: string; description?: React.ReactNode; confirmLabel?: string; destructive?: boolean; onConfirm: () => void | Promise<unknown>; children?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Отмена</AlertDialogCancel>
          <AlertDialogAction
            className={destructive ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
            disabled={busy}
            onClick={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
                setOpen(false);
              }
            }}
          >
            {busy && <span className="mr-2 size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function QtyStepper({ value, min = 1, max, onChange, disabled, size = "md" }: { value: number; min?: number; max: number; onChange: (n: number) => void; disabled?: boolean; size?: "sm" | "md" }) {
  const btn = size === "sm" ? "h-8 w-8" : "h-10 w-10";
  return (
    <div className="inline-flex items-center rounded-lg border bg-background">
      <button type="button" aria-label="Уменьшить количество" className={cn(btn, "flex items-center justify-center rounded-l-lg hover:bg-muted disabled:opacity-40")} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
        <Minus className="h-4 w-4" />
      </button>
      <span className="min-w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" aria-label="Увеличить количество" className={cn(btn, "flex items-center justify-center rounded-r-lg hover:bg-muted disabled:opacity-40")} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Avatar({ name, color, className }: { name: string; color: string; className?: string }) {
  const initials = name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <span className={cn("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white", className)} style={{ background: color }}>
      {initials}
    </span>
  );
}

const FLOW_STEPS: { key: OrderStatus; label: string; short: string }[] = [
  { key: "placed", label: "Оформлен", short: "Заказ" },
  { key: "confirmed", label: "Подтверждён", short: "Принят" },
  { key: "packed", label: "Упакован", short: "Собран" },
  { key: "shipped", label: "В пути", short: "В пути" },
  { key: "ready", label: "Готов", short: "Готов" },
  { key: "collected", label: "Получен", short: "Выдан" },
];

/** Compact horizontal progress for the standard lifecycle. */
export function OrderProgress({ status }: { status: OrderStatus }) {
  const order = FLOW_STEPS.map((s) => s.key);
  const effective: OrderStatus = ["return_requested", "return_accepted", "return_rejected", "refunded"].includes(status) ? "collected" : status;
  const idx = order.indexOf(effective);
  if (status === "cancelled") return <p className="text-sm text-muted-foreground">Заказ отменён.</p>;
  return (
    <ol className="grid grid-cols-6 gap-1">
      {FLOW_STEPS.map((s, i) => (
        <li key={s.key} className="flex flex-col gap-1.5">
          <span className={cn("h-1.5 rounded-full", i <= idx ? "bg-primary" : "bg-muted")} />
          <span className={cn("truncate text-[11px] sm:text-xs", i <= idx ? "font-medium text-foreground" : "text-muted-foreground")}><span className="sm:hidden">{s.short}</span><span className="hidden sm:inline">{s.label}</span></span>
        </li>
      ))}
    </ol>
  );
}

export function EventTimeline({ events }: { events: OrderEvent[] }) {
  return (
    <ol className="relative space-y-4 border-l pl-5">
      {[...events].reverse().map((e, i) => (
        <li key={e.id} className="relative">
          <span className={cn("absolute -left-[27px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-background", i === 0 ? "bg-primary" : "bg-muted-foreground/40")}>
            {i === 0 && <Check className="h-2.5 w-2.5 text-white" strokeWidth={4} />}
          </span>
          <p className={cn("text-sm", i === 0 ? "font-semibold" : "font-medium")}>{e.action}</p>
          <p className="text-xs text-muted-foreground">
            {fmtDate(e.createdAt, true)} · {e.actorName}
          </p>
        </li>
      ))}
    </ol>
  );
}

export function GridSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="aspect-[4/5] w-full rounded-xl" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-lg" />
      ))}
    </div>
  );
}

export function FieldError({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return <p className="mt-1 text-xs font-medium text-destructive">{children}</p>;
}

export function LoadingButton(props: ButtonProps) {
  return <Button {...props} />;
}
