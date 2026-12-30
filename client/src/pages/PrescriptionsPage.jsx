import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, FileText, MessageCircle, PackageCheck, Printer, Search } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { buildPrescriptionWhatsAppLink, formatDate, formatDateTime } from "@/lib/format";
import { printPrescription } from "@/lib/print";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DispenseDialog } from "@/components/DispenseDialog";

export default function PrescriptionsPage() {
  const { user } = useAuth();
  const canDispense = user?.role === "pharmacist" || user?.role === "admin";
  const [selectedRx, setSelectedRx] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  const { data, isLoading } = useQuery({
    queryKey: ["prescriptions"],
    queryFn: async () => (await api.get("/prescriptions")).data,
  });

  const prescriptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = (data?.prescriptions || []).filter((pr) => {
      if (statusFilter !== "all" && pr.status !== statusFilter) return false;
      if (!q) return true;
      const inMeds = (pr.items || []).some((it) => it.medicine_name?.toLowerCase().includes(q));
      return (
        pr.patient_name?.toLowerCase().includes(q) ||
        pr.patient_phone?.toLowerCase().includes(q) ||
        pr.doctor_name?.toLowerCase().includes(q) ||
        pr.diagnosis?.toLowerCase().includes(q) ||
        inMeds
      );
    });
    list = [...list].sort((a, b) => {
      if (sortBy === "oldest") return new Date(a.created_at) - new Date(b.created_at);
      if (sortBy === "patient") return (a.patient_name || "").localeCompare(b.patient_name || "");
      return new Date(b.created_at) - new Date(a.created_at);
    });
    return list;
  }, [data?.prescriptions, search, statusFilter, sortBy]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Prescriptions"
        description="Immutable historical snapshots of prescribed medicines with print-ready PDF, dispensing, and WhatsApp sharing"
      />

      {/* Search, Filter & Sort Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <Input
            placeholder="Search patient, doctor, or medicine..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="partially_dispensed">Partially Dispensed</option>
          <option value="dispensed">Dispensed</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
        >
          <option value="newest">Sort: Newest First</option>
          <option value="oldest">Sort: Oldest First</option>
          <option value="patient">Sort: Patient A–Z</option>
        </select>
        <span className="ml-auto text-xs text-slate-500 tabular-nums">{prescriptions.length} results</span>
      </div>

      {isLoading ? (
        <div className="h-64 animate-pulse rounded-lg border bg-white" />
      ) : prescriptions.length === 0 ? (
        <EmptyState icon={FileText} title="No prescriptions found" description="Try adjusting your search or status filter." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {prescriptions.map((pr) => (
            <div key={pr.id} className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{pr.patient_name}</div>
                  <div className="text-[11px] text-slate-500">
                    {pr.doctor_name} · {formatDateTime(pr.created_at)}
                  </div>
                </div>
                <StatusPill status={pr.status} />
              </div>
              {pr.diagnosis && <div className="text-xs text-slate-600"><span className="font-medium">Dx:</span> {pr.diagnosis}</div>}
              <div className="divide-y divide-slate-100 rounded-md border border-slate-100 bg-slate-50/70">
                {(pr.items || []).map((it) => (
                  <div key={it.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div>
                      <span className="font-semibold text-slate-800">{it.medicine_name}</span>{" "}
                      <span className="text-slate-500">{it.strength}</span>
                      <div className="text-[10px] text-teal-800 font-medium font-mono">
                        Dosage: {it.morning}-{it.afternoon}-{it.night} · {it.duration_days}d · {it.instructions || "As directed"}
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="font-semibold text-slate-800">
                        {it.quantity_dispensed}/{it.quantity_prescribed}
                      </div>
                      <div className="text-[10px] text-slate-400">Stock: {it.available_stock}</div>
                    </div>
                  </div>
                ))}
              </div>
              {pr.follow_up_date && (
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-100 rounded px-2.5 py-1">
                  <CalendarDays className="h-3 w-3" /> Follow-up: Come back on {formatDate(pr.follow_up_date)}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1.5 border-t border-slate-100">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-[11px]"
                  onClick={() => printPrescription(pr)}
                >
                  <Printer className="mr-1 h-3 w-3" /> Print / PDF
                </Button>
                <a
                  href={buildPrescriptionWhatsAppLink(pr)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3 w-3" /> WhatsApp
                </a>
                {canDispense && pr.status !== "dispensed" && pr.status !== "cancelled" && (
                  <Button
                    size="sm"
                    className="h-7 px-2.5 text-[11px] bg-teal-700 hover:bg-teal-800 text-white"
                    onClick={() => setSelectedRx(pr)}
                  >
                    <PackageCheck className="mr-1 h-3 w-3" /> Dispense
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <DispenseDialog prescription={selectedRx} onClose={() => setSelectedRx(null)} />
    </div>
  );
}
