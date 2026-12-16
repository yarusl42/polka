import { useEffect, useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import { toast } from "sonner";
import { ArrowRight, ShoppingBag, Store, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Logo } from "@/components/common";
import { authApi, DEMO_ACCOUNTS } from "@/lib/api";
import type { Role } from "@/lib/db/schema";
import { useSession } from "@/components/app/session";

const ICON: Record<Role, React.ComponentType<{ className?: string }>> = { customer: ShoppingBag, seller: Store, pickup: Warehouse };
const COLOR: Record<Role, string> = { customer: "#E8452C", seller: "#2B59C3", pickup: "#1B998B" };
const HOME: Record<Role, string> = { customer: "/", seller: "/seller", pickup: "/pickup" };

export default function LoginPage() {
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const { user } = useSession();
  const [target, setTarget] = useState<{ role: Role; path: string } | null>(null);
  // Navigate only once the shared session reflects the new account, so role guards never see a stale user.
  useEffect(() => {
    if (target && user?.role === target.role) nav(target.path, { replace: true });
  }, [target, user, nav]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function signIn(e: string, p: string, key: string) {
    setBusy(key);
    setErrors({});
    try {
      const u = await authApi.login(e, p);
      toast.success(`Здравствуйте, ${u.name.split(" ")[0]}!`);
      const from = loc.state?.from;
      setTarget({ role: u.role, path: from && u.role === "customer" && !from.startsWith("/seller") && !from.startsWith("/pickup") ? from : HOME[u.role] });
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-ink p-12 text-white lg:flex">
        <Logo inverted />
        <div className="relative z-10 max-w-lg">
          <h1 className="text-4xl font-bold leading-[1.1]">Один маркетплейс. Три стороны каждого заказа.</h1>
          <p className="mt-4 text-lg text-white/70">
            Покупатели покупают, продавцы отгружают, пункты выдачи передают заказ. Каждое действие меняет одну общую базу данных, поэтому один заказ можно проследить от карточки товара до отзыва.
          </p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[["48", "товаров в 8 категориях"], ["6", "независимых продавцов"], ["4", "пункта выдачи"]].map(([n, l]) => (
              <div key={l} className="rounded-xl bg-white/[0.06] p-4">
                <div className="text-3xl font-bold">{n}</div>
                <div className="mt-1 text-sm text-white/60">{l}</div>
              </div>
            ))}
          </div>
        </div>
        <p className="relative z-10 text-sm text-white/50">Интерактивный бизнес-прототип. Все данные демонстрационные и хранятся в этом браузере.</p>
        <div className="pointer-events-none absolute -right-24 top-24 h-[420px] w-[420px] rounded-full bg-primary/30 blur-3xl" />
      </section>

      <section className="flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h2 className="text-2xl font-bold text-ink">Вход в Polka</h2>
          <p className="mt-1 text-sm text-muted-foreground">Выберите демо-аккаунт для входа в один клик или воспользуйтесь формой ниже.</p>

          <div className="mt-6 grid gap-3">
            {DEMO_ACCOUNTS.map((a) => {
              const Icon = ICON[a.role];
              return (
                <button
                  key={a.role}
                  onClick={() => signIn(a.email, a.password, a.role)}
                  disabled={!!busy}
                  className="group flex items-center gap-4 rounded-xl border bg-card p-4 text-left transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: COLOR[a.role] }}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{a.title}</span>
                    <span className="block text-sm text-muted-foreground">{a.subtitle}</span>
                    <span className="block font-mono text-xs text-muted-foreground">{a.email}</span>
                  </span>
                  {busy === a.role ? (
                    <span className="size-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  ) : (
                    <ArrowRight className="h-5 w-5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> или войдите по email <span className="h-px flex-1 bg-border" />
          </div>

          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const errs: typeof errors = {};
              if (!/^\S+@\S+\.\S+$/.test(email)) errs.email = "Введите корректный email";
              if (password.length < 4) errs.password = "Введите пароль";
              if (Object.keys(errs).length) return setErrors(errs);
              signIn(email, password, "form");
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} placeholder="customer@demo.com" />
              <FieldError>{errors.email}</FieldError>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Пароль</Label>
              <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} placeholder="demo123" />
              <FieldError>{errors.password}</FieldError>
            </div>
            {errors.form && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{errors.form}</p>}
            <Button type="submit" className="w-full" size="lg" loading={busy === "form"}>Войти</Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Просто посмотреть? <Link to="/" className="font-medium text-primary hover:underline">Перейти в каталог</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
