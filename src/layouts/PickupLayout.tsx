import { NavLink, Outlet } from "react-router-dom";
import { History, LayoutDashboard, PackageSearch, RotateCcw, Truck, Boxes } from "lucide-react";
import { Logo } from "@/components/common";
import { NotificationBell } from "@/components/app/NotificationBell";
import { RoleSwitcher } from "@/components/app/RoleSwitcher";
import { pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn } from "@/lib/utils";

export default function PickupLayout() {
  const { data } = useQuery(() => pickupApi.dashboard(), []);
  const tabs = [
    { to: "/pickup", label: "Обзор", icon: LayoutDashboard, end: true },
    { to: "/pickup/issue", label: "Выдача заказа", icon: PackageSearch },
    { to: "/pickup/incoming", label: "Входящие", icon: Truck, count: data?.expected },
    { to: "/pickup/storage", label: "На хранении", icon: Boxes, count: data?.awaiting },
    { to: "/pickup/returns", label: "Возвраты", icon: RotateCcw, count: data?.pendingReturns },
    { to: "/pickup/history", label: "История", icon: History },
  ];
  return (
    <div className="min-h-screen bg-[#F3F5F4]">
      <header className="sticky top-0 z-30 bg-[#0E3B36] text-white">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-4 px-4 md:px-6">
          <Logo inverted />
          <div className="hidden min-w-0 border-l border-white/20 pl-4 sm:block">
            <p className="truncate text-sm font-semibold">{data?.point.name ?? "Пункт выдачи"}</p>
            <p className="truncate text-xs text-white/60">{data?.point.address} · {data?.point.hours}</p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell dark />
            <RoleSwitcher dark />
          </div>
        </div>
        <nav aria-label="Пункт выдачи" className="mx-auto flex max-w-[1280px] gap-1 overflow-x-auto px-2 scrollbar-none md:px-4">
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => cn("flex items-center gap-2 whitespace-nowrap border-b-[3px] px-4 py-3 text-[15px] font-medium transition-colors", isActive ? "border-[#5EEAD4] text-white" : "border-transparent text-white/65 hover:text-white")}>
              <t.icon className="h-5 w-5" />
              {t.label}
              {!!t.count && <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs tabular-nums">{t.count}</span>}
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
