import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { Logo } from "@/components/common";
import { AccountMenu } from "@/components/app/AccountMenu";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

export function OnboardingShell({ title, subtitle, steps, current, onStep, children, aside }: {
  title: string;
  subtitle?: string;
  steps?: { title: string; done: boolean }[];
  current?: number;
  /** Lets the user jump back to a finished step, e.g. to fix what a reviewer asked about. */
  onStep?: (index: number) => void;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-muted/40">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center gap-3">
          <Link to="/" aria-label={t("onboarding.shell.polkaHome")}><Logo /></Link>
          <div className="ms-auto flex items-center gap-1">
            <LanguageSwitcher />
            <AccountMenu compact />
          </div>
        </div>
      </header>
      <main className="container max-w-5xl py-8">
        <h1 className="text-2xl font-bold text-ink md:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-muted-foreground">{subtitle}</p>}
        <div className={cn("mt-6 grid gap-6", steps && "md:grid-cols-[220px_1fr]")}>
          {steps && (
            <ol className="flex gap-2 overflow-x-auto md:flex-col md:gap-1" aria-label={t("onboarding.shell.registrationSteps")}>
              {steps.map((s, i) => {
                const marker = (
                  <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs", s.done ? "border-success bg-success text-white" : i === current ? "border-primary text-primary" : "")}>
                    {s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                );
                const itemClass = cn("flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm", i === current ? "bg-background font-semibold shadow-sm" : "text-muted-foreground");
                return (
                  <li key={s.title} aria-current={i === current ? "step" : undefined}>
                    {onStep && s.done && i !== current ? (
                      <button type="button" onClick={() => onStep(i)} className={cn(itemClass, "w-full text-start hover:bg-background hover:text-foreground")}>
                        {marker}
                        {s.title}
                      </button>
                    ) : (
                      <div className={itemClass}>
                        {marker}
                        {s.title}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <div className="min-w-0 space-y-4">
            {children}
            {aside}
          </div>
        </div>
      </main>
    </div>
  );
}

export function Card({ title, description, children }: { title?: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-background p-5 md:p-6">
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className={cn(title && "mt-5")}>{children}</div>
    </section>
  );
}

export function ReviewRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2 text-sm sm:grid-cols-[200px_1fr]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value || "—"}</dd>
    </div>
  );
}
