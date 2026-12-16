import { NavLink, Outlet } from "react-router-dom";
import { History, LayoutDashboard, PackageSearch, RotateCcw, Settings2, Truck, Boxes } from "lucide-react";
import { Logo } from "@/components/common";
import { NotificationBell } from "@/components/app/NotificationBell";
import { AccountMenu } from "@/components/app/AccountMenu";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { todayHours } from "@/lib/hours";
import { pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

export default function PickupLayout() {
  const { data } = useQuery(() => pickupApi.dashboard(), []);
  const tabs = [
    { to: "/pickup", label: t("layouts.pickupLayout.overview"), icon: LayoutDashboard, end: true },
    { to: "/pickup/issue", label: t("layouts.pickupLayout.handOverOrder"), icon: PackageSearch },
    { to: "/pickup/incoming", label: t("layouts.pickupLayout.incoming"), icon: Truck, count: data?.expected },
    { to: "/pickup/storage", label: t("layouts.pickupLayout.storage"), icon: Boxes, count: data?.awaiting },
    { to: "/pickup/returns", label: t("layouts.pickupLayout.returns"), icon: RotateCcw, count: data?.pendingReturns },
    { to: "/pickup/history", label: t("layouts.pickupLayout.history"), icon: History },
    { to: "/pickup/settings", label: t("layouts.pickupLayout.settings"), icon: Settings2 },
  ];
  return (
    <div className="min-h-screen bg-[#F3F5F4]">
      <header className="sticky top-0 z-30 bg-[#0E3B36] text-white">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-4 px-4 md:px-6">
          <Logo inverted />
          <div className="hidden min-w-0 border-s border-white/20 ps-4 sm:block">
            <p className="truncate text-sm font-semibold">{data?.point.name ?? t("layouts.pickupLayout.pickupPoint")}</p>
            <p className="truncate text-xs text-white/60">{data?.point.address}{data && ` · ${todayHours(data.point.hours) ? t("layouts.pickupLayout.today", { todayHours: todayHours(data.point.hours) }) : t("layouts.pickupLayout.closedToday")}`}</p>
          </div>
          <div className="ms-auto flex items-center gap-1">
            <LanguageSwitcher dark className="hidden sm:flex" />
            <NotificationBell dark />
            <AccountMenu dark />
          </div>
        </div>
        <nav aria-label={t("layouts.pickupLayout.pickupPoint")} className="mx-auto flex max-w-[1280px] gap-1 overflow-x-auto px-2 scrollbar-none md:px-4">
          {tabs.map((tab) => (
            <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => cn("flex items-center gap-2 whitespace-nowrap border-b-[3px] px-4 py-3 text-[15px] font-medium transition-colors", isActive ? "border-[#5EEAD4] text-white" : "border-transparent text-white/65 hover:text-white")}>
              <tab.icon className="h-5 w-5" />
              {tab.label}
              {!!tab.count && <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs tabular-nums">{tab.count}</span>}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-[1280px] p-4 pb-24 md:p-6">
        <Outlet />
      </main>
    </div>
  );
}
