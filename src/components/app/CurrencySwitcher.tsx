import { useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";
import { profileApi } from "@/lib/api";
import { CURRENCIES, getCurrencyVersion, selectedCurrency, setCurrency, subscribeCurrency, type CurrencyCode } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { useSession } from "./session";

export function CurrencySwitcher({ className }: { className?: string }) {
  useSyncExternalStore(subscribeCurrency, getCurrencyVersion);
  const { user, setUser } = useSession();
  const current = CURRENCIES.find((c) => c.code === selectedCurrency())!;
  const choose = async (code: CurrencyCode) => {
    setCurrency(code);
    // Remember it on the account too, so it follows the user to other devices
    if (user && user.currency !== code) setUser(await profileApi.update({ currency: code }).catch(() => user));
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn("flex h-9 items-center gap-1 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
          aria-label={t("app.currency.label")}
        >
          <span aria-hidden className="text-base leading-none">{current.symbol}</span>
          {current.code}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>{t("app.currency.label")}</DropdownMenuLabel>
        {CURRENCIES.map((c) => (
          <DropdownMenuItem key={c.code} onSelect={() => choose(c.code)}>
            <span className="w-5 text-center font-semibold">{c.symbol}</span>
            <span className="flex-1">{t(`app.currency.${c.code}`)}</span>
            {c.code === current.code && <Check className="text-primary" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("app.currency.note")}</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
