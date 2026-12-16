import { useNavigate } from "react-router-dom";
import { ChevronDown, Heart, KeyRound, LogOut, MessageSquare, Package, Settings2, ShieldCheck, Store, User, Warehouse } from "lucide-react";
import { messagesApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/common";
import { authApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { pointState, storeState, useSession } from "./session";
import { t } from "@/i18n";

export function AccountMenu({ dark, compact }: { dark?: boolean; compact?: boolean }) {
  const { user } = useSession();
  const nav = useNavigate();
  if (!user) {
    return (
      <div className="flex items-center gap-1">
        <Button size="sm" variant={dark ? "secondary" : "ghost"} onClick={() => nav("/login")}>{t("app.accountMenu.sign")}</Button>
        <Button size="sm" className="hidden sm:inline-flex" onClick={() => nav("/register")}>{t("app.accountMenu.signUp")}</Button>
      </div>
    );
  }
  return <SignedInMenu dark={dark} compact={compact} />;
}

function SignedInMenu({ dark, compact }: { dark?: boolean; compact?: boolean }) {
  const { user, setUser } = useSession();
  const nav = useNavigate();
  const { data: unread } = useQuery(() => messagesApi.unread(), []);
  if (!user) return null;
  const store = storeState(user);
  const point = pointState(user);
  const storeSubtitle = { none: t("app.accountMenu.sellPolka"), onboarding: t("app.accountMenu.registrationNotFinished"), pending_review: t("review.underReviewShort"), suspended: t("app.accountMenu.storeSuspended"), active: user.store?.role === "staff" ? t("team.staffOf") : t("app.accountMenu.sellerDashboard") }[store];
  const pointSubtitle = { none: t("app.accountMenu.becomePartnerJoinCode"), onboarding: t("app.accountMenu.registrationNotFinished"), pending_review: t("review.underReviewShort"), suspended: t("review.pointSuspendedShort"), paused: t("app.accountMenu.pointPaused"), active: t("app.accountMenu.pickupPointDashboard") }[point];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn("flex items-center gap-2 rounded-full py-1 ps-1 pe-2 text-start text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", dark ? "hover:bg-white/10" : "hover:bg-muted")}
          aria-label={t("app.accountMenu.accountMenu")}
        >
          <Avatar name={user.name} color={user.avatarColor} className="h-8 w-8 text-xs" />
          {!compact && (
            <span className="hidden min-w-0 max-w-[160px] leading-tight lg:block">
              <span className={cn("block truncate font-medium", dark && "text-white")}>{user.name}</span>
              <span className={cn("block truncate text-xs", dark ? "text-white/60" : "text-muted-foreground")}>{user.email}</span>
            </span>
          )}
          <ChevronDown className={cn("h-4 w-4", dark ? "text-white/70" : "text-muted-foreground")} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-foreground">
          <span className="block truncate text-sm font-semibold">{user.name}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => nav("/account/orders")}><Package /> {" "}{t("app.accountMenu.myOrders")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => nav("/account/messages")}>
          <MessageSquare /> {t("msg.messages")}
          {!!unread?.customer && <span className="ms-auto rounded-full bg-primary px-1.5 text-[11px] font-semibold text-white">{unread.customer}</span>}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => nav("/favorites")}><Heart /> {" "}{t("app.accountMenu.favorites")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => nav("/account/profile")}><User /> {" "}{t("app.accountMenu.profile")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => nav("/account/security")}><KeyRound /> {" "}{t("app.accountMenu.passwordSign")}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("app.accountMenu.business")}</DropdownMenuLabel>
        <WorkspaceItem
          icon={Store}
          color="#2B59C3"
          onSelect={() => nav(store === "active" || store === "suspended" ? "/seller" : "/seller/onboarding")}
          title={store === "none" ? t("app.accountMenu.openStore") : user.store!.name}
          subtitle={storeSubtitle}
        />
        <WorkspaceItem
          icon={Warehouse}
          color="#1B998B"
          onSelect={() => nav(["none", "onboarding", "pending_review"].includes(point) ? "/pickup/onboarding" : "/pickup")}
          title={point === "none" ? t("app.accountMenu.openPickupPoint") : user.pickupPoint!.name}
          subtitle={pointSubtitle}
        />
        {user.isAdmin && <WorkspaceItem icon={ShieldCheck} color="#7B5EA7" onSelect={() => nav("/admin")} title={t("admin.nav.title")} subtitle={t("admin.menuHint")} />}
        <DropdownMenuSeparator />
        {store === "active" && user.store?.role === "owner" && <DropdownMenuItem onSelect={() => nav("/seller/settings")}><Settings2 /> {" "}{t("app.accountMenu.storeSettings")}</DropdownMenuItem>}
        <DropdownMenuItem
          onSelect={async () => {
            await authApi.logout().catch(() => undefined);
            setUser(null);
            nav("/");
          }}
        >
          <LogOut /> {" "}{t("app.accountMenu.signOut")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function WorkspaceItem({ icon: Icon, color, title, subtitle, onSelect }: { icon: React.ComponentType<{ className?: string }>; color: string; title: string; subtitle: string; onSelect: () => void }) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="items-start">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white" style={{ background: color }}>
        <Icon className="!size-4" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
      </span>
    </DropdownMenuItem>
  );
}
