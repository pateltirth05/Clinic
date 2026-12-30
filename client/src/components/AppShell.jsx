import { useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  FlaskConical,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Package,
  Pill,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Stethoscope,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useSocket } from "@/context/SocketContext";
import { api } from "@/lib/api";
import { ROLE_LABELS, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const NAV_GROUPS = [
  {
    label: "Workspace",
    items: [
      { to: "/app/dashboard", label: "Overview", icon: LayoutDashboard, roles: ["admin", "receptionist", "doctor", "pharmacist", "lab_technician", "accountant"] },
      { to: "/app/appointments", label: "Appointments", icon: CalendarDays, roles: ["admin", "receptionist", "doctor"] },
      { to: "/app/queue", label: "Reception Queue", icon: ListOrdered, roles: ["admin", "receptionist", "doctor"] },
    ],
  },
  {
    label: "Healthcare",
    items: [
      { to: "/app/patients", label: "Patients", icon: Users, roles: ["admin", "receptionist", "doctor"] },
      { to: "/app/doctors", label: "Doctors & Schedules", icon: Stethoscope, roles: ["admin", "receptionist", "doctor"] },
      { to: "/app/consultations", label: "Consultations", icon: ClipboardList, roles: ["admin", "doctor"] },
      { to: "/app/prescriptions", label: "Prescriptions", icon: FileText, roles: ["admin", "doctor", "pharmacist", "receptionist"] },
      { to: "/app/laboratory", label: "Laboratory", icon: FlaskConical, roles: ["admin", "doctor", "lab_technician"] },
    ],
  },
  {
    label: "Operations",
    items: [
      { to: "/app/pharmacy", label: "Pharmacy", icon: Pill, roles: ["admin", "pharmacist"] },
      { to: "/app/inventory", label: "Inventory (FEFO)", icon: Package, roles: ["admin", "pharmacist"] },
      { to: "/app/purchases", label: "Purchases", icon: ShoppingCart, roles: ["admin", "pharmacist"] },
      { to: "/app/billing", label: "Billing & Payments", icon: Receipt, roles: ["admin", "accountant", "receptionist", "pharmacist", "lab_technician"] },
    ],
  },
  {
    label: "Management",
    items: [
      { to: "/app/employees", label: "Employees", icon: UserCheck, roles: ["admin", "accountant"] },
      { to: "/app/audit-logs", label: "Audit Logs", icon: ShieldCheck, roles: ["admin"] },
      { to: "/app/settings", label: "Settings", icon: Settings, roles: ["admin"] },
    ],
  },
];

export default function AppShell() {
  const { user, logout } = useAuth();
  const { connected } = useSocket();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ["notifications"],
    queryFn: async () => (await api.get("/management/notifications")).data,
    refetchInterval: 45000,
  });

  const markRead = useMutation({
    mutationFn: (id) => api.post(`/management/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const notifications = notifData?.notifications || [];
  const unreadCount = notifications.filter((n) => n.status !== "read").length;

  const filteredGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => !i.roles || i.roles.includes(user?.role)),
  })).filter((g) => g.items.length > 0);

  const allItems = filteredGroups.flatMap((g) => g.items);
  const activeItem = allItems.find((i) => location.pathname.startsWith(i.to));

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const initials = (user?.full_name || "CB")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Brand Header */}
      <div className={cn("flex h-15 items-center border-b border-slate-200 px-4", collapsed ? "justify-center" : "justify-between")}>
        <Link to="/app/dashboard" className="flex items-center gap-2.5 overflow-hidden">
          <img
            src="https://bundals.com/assets/img/plush/ind-medical.webp?v=3"
            alt="Clinic Bundal logo"
            className="h-8 w-8 shrink-0 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shadow-xs"
          />
          {!collapsed && (
            <div className="leading-tight truncate">
              <div className="text-[14px] font-semibold tracking-tight text-slate-900">Clinic Bundal</div>
              <div className="text-[11px] font-medium text-slate-500">Healthcare ERP</div>
            </div>
          )}
        </Link>
        {!collapsed && (
          <button
            onClick={() => setCollapsed(true)}
            className="hidden lg:flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title="Collapse sidebar"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {filteredGroups.map((group) => (
          <div key={group.label}>
            {!collapsed && (
              <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {group.label}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors",
                        collapsed && "justify-center px-2",
                        isActive
                          ? "bg-teal-50 text-teal-800 font-semibold"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-teal-700" : "text-slate-400")} />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Expand button when collapsed */}
      {collapsed && (
        <div className="hidden lg:flex justify-center py-2 border-t border-slate-100">
          <button
            onClick={() => setCollapsed(false)}
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title="Expand sidebar"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Profile Footer */}
      <div className="border-t border-slate-200 p-3 space-y-2.5">
        <div className={cn("flex items-center gap-2.5", collapsed && "justify-center")}>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
            {initials}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-slate-900">{user?.full_name}</div>
              <div className="truncate text-[11px] text-slate-500">{ROLE_LABELS[user?.role] || user?.role}</div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          title="Sign Out"
          className={cn(
            "flex w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 cursor-pointer",
            collapsed && "justify-center px-1.5"
          )}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#f6f8f9]">
      {/* Desktop Sidebar */}
      <aside className={cn("hidden lg:block shrink-0 transition-all duration-200", collapsed ? "w-[68px]" : "w-[244px]")}>
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-[244px] h-full">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="flex h-15 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 font-medium">{user?.clinic_name || "Clinic Bundal"}</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeItem?.label || "Workspace"}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              target="_blank"
              className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              Patient Portal
              <ExternalLink className="h-3 w-3" />
            </Link>

            {/* Real-time Socket Indicator */}
            <div
              className={cn(
                "hidden sm:flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
                connected
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-50 text-amber-700"
              )}
              title={connected ? "Live updates active" : "Reconnecting to live updates..."}
            >
              {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {connected ? "Live" : "Offline"}
            </div>

            {/* Notifications */}
            <Popover>
              <PopoverTrigger className="relative flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-teal-700 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <div className="flex items-center justify-between border-b px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-slate-900">Notifications</span>
                  <Badge variant="secondary" className="text-[10px]">{unreadCount} unread</Badge>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">No notifications yet.</div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => n.status !== "read" && markRead.mutate(n.id)}
                        className={cn(
                          "cursor-pointer px-3.5 py-2.5 hover:bg-slate-50 transition-colors",
                          n.status !== "read" && "bg-teal-50/40"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                          {n.status !== "read" && <span className="h-1.5 w-1.5 rounded-full bg-teal-600 shrink-0" />}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600 leading-relaxed">{n.message}</p>
                        <div className="mt-1 text-[10px] text-slate-400">{formatDateTime(n.created_at)}</div>
                      </div>
                    ))
                  )}
                </div>
              </PopoverContent>
            </Popover>

            {/* User Profile Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-2 rounded-md border border-slate-200 bg-white pl-1.5 pr-2.5 py-1 hover:bg-slate-50">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-700 text-[10px] font-bold text-white">
                  {initials}
                </div>
                <span className="hidden md:inline text-xs font-medium text-slate-700 max-w-[120px] truncate">
                  {user?.full_name}
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>
                  <div className="text-xs font-semibold text-slate-900">{user?.full_name}</div>
                  <div className="text-[11px] font-normal text-slate-500">{user?.email}</div>
                  <Badge variant="outline" className="mt-1.5 text-[10px] border-teal-200 bg-teal-50 text-teal-800">
                    {ROLE_LABELS[user?.role] || user?.role}
                  </Badge>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/app/dashboard")}>
                  <LayoutDashboard className="mr-2 h-3.5 w-3.5" /> Dashboard
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout} className="text-rose-600 focus:text-rose-700">
                  <LogOut className="mr-2 h-3.5 w-3.5" /> Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Workspace Content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <div className="mx-auto max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
