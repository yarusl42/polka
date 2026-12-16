import { Check, Globe } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { t,LOCALES, getLocale, setLocale, type Locale } from "@/i18n";
import { profileApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useSession } from "./session";

export async function changeLanguage(code: Locale, signedIn: boolean) {
  if (code === getLocale()) return;
  // Remember the choice on the account too, so emails arrive in the same language
  if (signedIn) await profileApi.update({ locale: code }).catch(() => undefined);
  setLocale(code);
}

export function LanguageSwitcher({ dark, className }: { dark?: boolean; className?: string }) {
  const { user } = useSession();
  const current = LOCALES.find((l) => l.code === getLocale())!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn("flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", dark ? "text-white/80 hover:bg-white/10" : "text-muted-foreground hover:bg-muted hover:text-foreground", className)}
          aria-label={t("app.languageSwitcher.interfaceLanguage")}
        >
          <Globe className="h-4 w-4" />
          {current.short}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {LOCALES.map((l) => (
          <DropdownMenuItem key={l.code} onSelect={() => changeLanguage(l.code, !!user)}>
            <span className="flex-1" lang={l.code}>{l.label}</span>
            {l.code === current.code && <Check className="text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
