import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ChevronDown, Compass, LogOut, RotateCcw, Settings2, Store, ShoppingBag, Warehouse, Check } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar } from "@/components/common";
import { authApi, guideApi, settingsApi, isPersistent } from "@/lib/api";
import type { Role } from "@/lib/db/schema";
import { useSession } from "./session";
import { cn } from "@/lib/utils";
import { useQuery } from "@/hooks/useApi";

export const ROLE_META: Record<Role, { label: string; home: string; icon: React.ComponentType<{ className?: string }>; color: string }> = {
  customer: { label: "Покупатель", home: "/", icon: ShoppingBag, color: "#E8452C" },
  seller: { label: "Продавец", home: "/seller", icon: Store, color: "#2B59C3" },
  pickup: { label: "Пункт выдачи", home: "/pickup", icon: Warehouse, color: "#1B998B" },
};

export async function switchTo(role: Role, nav: (p: string) => void, path?: string) {
  await authApi.switchRole(role);
  nav(path ?? ROLE_META[role].home);
}

export function RoleSwitcher({ dark, compact }: { dark?: boolean; compact?: boolean }) {
  const { user } = useSession();
  const nav = useNavigate();
  const [resetOpen, setResetOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!user) {
    return (
      <Button size="sm" variant={dark ? "secondary" : "outline"} onClick={() => nav("/login")}>
        Войти
      </Button>
    );
  }
  const meta = ROLE_META[user.role];
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className={cn("flex items-center gap-2 rounded-full py-1 pl-1 pr-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", dark ? "hover:bg-white/10" : "hover:bg-muted")} aria-label="Аккаунт и переключение демо-ролей">
            <Avatar name={user.name} color={user.avatarColor} className="h-8 w-8 text-xs" />
            {!compact && (
              <span className="hidden min-w-0 leading-tight lg:block">
                <span className={cn("block truncate font-medium", dark && "text-white")}>{user.name}</span>
                <span className={cn("block text-xs", dark ? "text-white/60" : "text-muted-foreground")}>{meta.label}</span>
              </span>
            )}
            <ChevronDown className={cn("h-4 w-4", dark ? "text-white/70" : "text-muted-foreground")} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-foreground">
            <span className="block text-sm font-semibold">{user.name}</span>
            <span className="block text-xs font-normal text-muted-foreground">{user.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Сменить демо-аккаунт</DropdownMenuLabel>
          {(Object.keys(ROLE_META) as Role[]).map((r) => {
            const M = ROLE_META[r];
            return (
              <DropdownMenuItem
                key={r}
                onSelect={async () => {
                  if (r === user.role) return nav(M.home);
                  await switchTo(r, nav);
                  toast.success(`Вы вошли как ${M.label.toLowerCase()}`);
                }}
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-md text-white" style={{ background: M.color }}>
                  <M.icon className="!size-4" />
                </span>
                <span className="flex-1">{M.label}</span>
                {r === user.role && <Check className="text-primary" />}
              </DropdownMenuItem>
            );
          })}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => guideApi.set({ open: true })}>
            <Compass /> Демо-тур для инвесторов
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
            <Settings2 /> Настройки маркетплейса
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setResetOpen(true)} className="text-destructive focus:text-destructive">
            <RotateCcw /> Сбросить демо-данные
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={async () => {
              await authApi.logout();
              nav("/login");
            }}
          >
            <LogOut /> Выйти
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Сбросить демо-данные?</AlertDialogTitle>
            <AlertDialogDescription>
              Все товары, заказы, корзины, отзывы и уведомления вернутся к исходному демо-состоянию. Всё, что было создано в этой сессии, будет удалено. Вы останетесь в системе.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Отмена</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              onClick={async (e) => {
                e.preventDefault();
                setBusy(true);
                await authApi.resetDemo();
                await guideApi.set({ step: 0 });
                setBusy(false);
                setResetOpen(false);
                toast.success("Демо-данные сброшены");
                nav(meta.home);
              }}
            >
              {busy ? "Сбрасываем…" : "Сбросить"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}

function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data } = useQuery(() => settingsApi.get(), [open]);
  const [rate, setRate] = useState<string>("");
  const [delay, setDelay] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const rateVal = rate === "" ? String(Math.round((data?.commissionRate ?? 0.1) * 1000) / 10) : rate;
  const delayVal = delay === "" ? String(data?.networkDelayMs ?? 250) : delay;
  const rateNum = Number(rateVal);
  const rateError = !Number.isFinite(rateNum) || rateNum < 0 || rateNum > 50 ? "Введите значение от 0 до 50" : "";
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setRate(""); setDelay(""); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Настройки маркетплейса</DialogTitle>
          <DialogDescription>Общие настройки платформы для всех ролей в этом демо.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (rateError) return;
            setSaving(true);
            try {
              await settingsApi.update({ commissionRate: rateNum / 100, networkDelayMs: Number(delayVal) || 0 });
              toast.success("Настройки сохранены");
              onOpenChange(false);
              setRate(""); setDelay("");
            } catch (err) {
              toast.error((err as Error).message);
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="rate">Комиссия маркетплейса, %</Label>
            <Input id="rate" inputMode="decimal" value={rateVal} onChange={(e) => setRate(e.target.value)} aria-invalid={!!rateError} />
            <p className={cn("text-xs", rateError ? "text-destructive" : "text-muted-foreground")}>{rateError || "Удерживается с каждого заказа, когда покупатель его получает."}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="delay">Имитация задержки сети, мс</Label>
            <Input id="delay" inputMode="numeric" value={delayVal} onChange={(e) => setDelay(e.target.value)} />
            <p className="text-xs text-muted-foreground">Делает демо-API похожим на настоящий сервер. 0 — без задержки.</p>
          </div>
          <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            Хранение данных: {isPersistent() ? "в этом браузере (сохраняются после обновления)" : "этот просмотрщик блокирует хранилище браузера, данные живут до закрытия страницы"}.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Отмена</Button>
            <Button type="submit" loading={saving} disabled={!!rateError}>Сохранить</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
