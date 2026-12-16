import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle2, Eye, EyeOff, MailCheck, Store, Truck, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError, Logo } from "@/components/common";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { useSession } from "@/components/app/session";
import { ApiError, authApi } from "@/lib/api";
import { t,getLocale } from "@/i18n";

function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-ink p-12 text-white lg:flex">
        <Link to="/" aria-label={t("auth.polkaHome")}><Logo inverted /></Link>
        <div className="relative z-10 max-w-lg">
          <h1 className="text-4xl font-bold leading-[1.1]">{t("auth.oneAccountShoppingSelling")}</h1>
          <p className="mt-4 text-lg text-white/70">{t("auth.shopIndependentStoresPick")}</p>
          <ul className="mt-10 space-y-4">
            {[
              [Store, t("auth.store5Steps"), t("auth.fillProfileBusinessDetails")],
              [Warehouse, t("auth.partnerPickupPoint"), t("auth.setAddressOpeningHours")],
              [Truck, t("auth.everyPartySeesOrder"), t("auth.customerSellerPickupPoint")],
            ].map(([Icon, h, p]) => {
              const I = Icon as React.ComponentType<{ className?: string }>;
              return (
                <li key={h as string} className="flex gap-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10"><I className="h-5 w-5" /></span>
                  <span>
                    <span className="block font-semibold">{h as string}</span>
                    <span className="block text-sm text-white/60">{p as string}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <p className="relative z-10 text-sm text-white/50">© Polka</p>
        <div className="pointer-events-none absolute -end-24 top-24 h-[420px] w-[420px] rounded-full bg-primary/30 blur-3xl" />
      </section>
      <section className="flex flex-col p-5 sm:p-10">
        <div className="flex items-center justify-between">
          <Link to="/" className="lg:invisible" aria-label={t("auth.polkaHome")}><Logo /></Link>
          <LanguageSwitcher />
        </div>
        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-md">
            <h2 className="text-2xl font-bold text-ink">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
        </div>
      </section>
    </div>
  );
}

function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pe-11" />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute end-1 top-1/2 flex h-8 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground" aria-label={show ? t("auth.hidePassword") : t("auth.showPassword")}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

const PASSWORD_HINT = t("auth.least8CharactersLeast");
function passwordProblem(p: string) {
  if (p.length < 8) return t("auth.passwordMustLeast8");
  if (!/[A-Za-zА-Яа-яא-ת]/.test(p) || !/\d/.test(p)) return t("auth.addLeastOneLetter");
  return "";
}

/** Only allow redirects inside the app. */
function safeFrom(from: unknown) {
  return typeof from === "string" && from.startsWith("/") && !from.startsWith("//") && !/^\/(login|register|forgot-password|reset-password)/.test(from) ? from : "/";
}

export function LoginPage() {
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const { setUser } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  return (
    <AuthShell title={t("auth.signPolka")} subtitle={t("auth.signShopRunStore")}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const errs: typeof errors = {};
          if (!/^\S+@\S+\.\S+$/.test(email)) errs.email = t("auth.enterValidEmail");
          if (!password) errs.password = t("auth.enterPassword");
          if (Object.keys(errs).length) return setErrors(errs);
          setBusy(true);
          setErrors({});
          try {
            const u = await authApi.login(email, password);
            setUser(u);
            toast.success(t("auth.hello", { value: u.name.split(" ")[0] }));
            nav(safeFrom(loc.state?.from), { replace: true });
          } catch (err) {
            setErrors({ form: (err as Error).message });
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="email">{t("auth.email")}</Label>
          <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} autoFocus />
          <FieldError>{errors.email}</FieldError>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">{t("auth.password")}</Label>
            <Link to="/forgot-password" className="text-sm font-medium text-primary hover:underline">{t("auth.forgotPassword")}</Link>
          </div>
          <PasswordInput id="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} />
          <FieldError>{errors.password}</FieldError>
        </div>
        {errors.form && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{errors.form}</p>}
        <Button type="submit" className="w-full" size="lg" loading={busy}>{t("auth.sign")}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t("auth.noAccountYet")}{" "}<Link to="/register" state={loc.state} className="font-medium text-primary hover:underline">{t("auth.signUp")}</Link>
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const { setUser } = useSession();
  const [form, setForm] = useState({ name: "", email: "", password: "", terms: false });
  const [errors, setErrors] = useState<Partial<Record<"name" | "email" | "password" | "terms" | "form", string>>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <AuthShell title={t("auth.createAccount")} subtitle={t("auth.oneAccountShoppingOpen")}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const errs: typeof errors = {};
          if (form.name.trim().length < 2) errs.name = t("auth.enterName");
          if (!/^\S+@\S+\.\S+$/.test(form.email)) errs.email = t("auth.enterValidEmail");
          const pw = passwordProblem(form.password);
          if (pw) errs.password = pw;
          if (!form.terms) errs.terms = t("auth.acceptTermsContinue");
          if (Object.keys(errs).length) return setErrors(errs);
          setBusy(true);
          setErrors({});
          try {
            const u = await authApi.register({ name: form.name.trim(), email: form.email.trim(), password: form.password, acceptTerms: true, locale: getLocale() });
            setUser(u);
            toast.success(t("auth.accountCreatedWelcomePolka"));
            nav(safeFrom(loc.state?.from), { replace: true });
          } catch (err) {
            const ae = err as ApiError;
            if (ae.code === "email_taken") setErrors({ email: ae.message });
            else setErrors({ form: ae.message });
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="name">{t("auth.fullName")}</Label>
          <Input id="name" autoComplete="name" value={form.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name} autoFocus />
          <FieldError>{errors.name}</FieldError>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">{t("auth.email")}</Label>
          <Input id="email" type="email" autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} aria-invalid={!!errors.email} />
          <FieldError>{errors.email}</FieldError>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">{t("auth.password")}</Label>
          <PasswordInput id="password" autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} aria-invalid={!!errors.password} />
          {errors.password ? <FieldError>{errors.password}</FieldError> : <p className="text-xs text-muted-foreground">{PASSWORD_HINT}</p>}
        </div>
        <div className="space-y-1">
          <label className="flex items-start gap-3 text-sm">
            <Checkbox checked={form.terms} onCheckedChange={(v) => set("terms", !!v)} className="mt-0.5" aria-invalid={!!errors.terms} />
            <span>{t("auth.iAcceptPolkaTerms")}</span>
          </label>
          <FieldError>{errors.terms}</FieldError>
        </div>
        {errors.form && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{errors.form}</p>}
        <Button type="submit" className="w-full" size="lg" loading={busy}>{t("auth.createAccount")}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t("auth.alreadyHaveAccount")}{" "}<Link to="/login" state={loc.state} className="font-medium text-primary hover:underline">{t("auth.sign")}</Link>
      </p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  if (sent) {
    return (
      <AuthShell title={t("auth.checkEmail")}>
        <div className="rounded-xl border bg-card p-5">
          <MailCheck className="h-8 w-8 text-primary" />
          <p className="mt-3 text-sm">{t("auth.ifAccountAddress")}{" "}<b>{email}</b> {" "}{t("auth.existsWeHaveSent")}</p>
        </div>
        <p className="mt-6 text-center text-sm"><Link to="/login" className="font-medium text-primary hover:underline">{t("auth.backSign")}</Link></p>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t("auth.passwordRecovery")} subtitle={t("auth.enterAccountEmailWe")}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!/^\S+@\S+\.\S+$/.test(email)) return setError(t("auth.enterValidEmail"));
          setBusy(true);
          setError("");
          try {
            await authApi.forgot(email.trim());
            setSent(true);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="email">{t("auth.email")}</Label>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!error} autoFocus />
          <FieldError>{error}</FieldError>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={busy}>{t("auth.sendLink")}</Button>
      </form>
      <p className="mt-6 text-center text-sm"><Link to="/login" className="font-medium text-primary hover:underline">{t("auth.backSign")}</Link></p>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const nav = useNavigate();
  const { setUser } = useSession();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (!token) {
    return (
      <AuthShell title={t("auth.linkInvalid")} subtitle={t("auth.requestNewPasswordReset")}>
        <Button asChild className="w-full" size="lg"><Link to="/forgot-password">{t("auth.requestLink")}</Link></Button>
      </AuthShell>
    );
  }
  if (done) {
    return (
      <AuthShell title={t("auth.passwordChanged")}>
        <div className="flex items-start gap-3 rounded-xl border bg-card p-5 text-sm">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-success" />
          <p>{t("auth.newPasswordSavedWe")}</p>
        </div>
        <Button className="mt-6 w-full" size="lg" onClick={() => nav("/", { replace: true })}>{t("auth.goShopping")}</Button>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t("auth.newPassword")} subtitle={PASSWORD_HINT}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const errs: typeof errors = {};
          const pw = passwordProblem(password);
          if (pw) errs.password = pw;
          if (confirm !== password) errs.confirm = t("auth.passwordsDoNotMatch");
          if (Object.keys(errs).length) return setErrors(errs);
          setBusy(true);
          setErrors({});
          try {
            const u = await authApi.reset(token, password);
            setUser(u);
            setDone(true);
          } catch (err) {
            setErrors({ form: (err as Error).message });
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="password">{t("auth.newPassword")}</Label>
          <PasswordInput id="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} autoFocus />
          <FieldError>{errors.password}</FieldError>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm">{t("auth.repeatPassword")}</Label>
          <PasswordInput id="confirm" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={!!errors.confirm} />
          <FieldError>{errors.confirm}</FieldError>
        </div>
        {errors.form && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {errors.form} <Link to="/forgot-password" className="font-medium underline">{t("auth.requestNewLink")}</Link>
          </p>
        )}
        <Button type="submit" className="w-full" size="lg" loading={busy}>{t("auth.savePassword")}</Button>
      </form>
    </AuthShell>
  );
}

export { PasswordInput, passwordProblem, PASSWORD_HINT };
