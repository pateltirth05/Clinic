import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, PackageCheck, Pill, Search } from "lucide-react";
import { api } from "@/lib/api";
import { buildPrescriptionWhatsAppLink, formatDateTime } from "@/lib/format";
import { PageHeader, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DispenseDialog } from "@/components/DispenseDialog";

const COLS = [
  { id: "pending", label: "New Prescription", accent: "border-t-amber-500" },
  { id: "partially_dispensed", label: "Partially Dispensed", accent: "border-t-sky-500" },
  { id: "dispensed", label: "Dispensed", accent: "border-t-emerald-500" },
];

export default function PharmacyPage() {
  const [selectedRx, setSelectedRx] = useState(null);
  const [search, setSearch] = useState("");
  const [doctorFilter, setDoctorFilter] = useState("all");

  const { data, isLoading } = useQuery({
    queryKey: ["prescriptions"],
    queryFn: async () => (await api.get("/prescriptions")).data,
  });

  const doctorNames = useMemo(() => {
    const set = new Set((data?.prescriptions || []).map((p) => p.doctor_name).filter(Boolean));
    return Array.from(set).sort();
  }, [data?.prescriptions]);

  const prescriptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.prescriptions || []).filter((p) => {
      if (doctorFilter !== "all" && p.doctor_name !== doctorFilter) return false;
      if (!q) return true;
      const inMeds = (p.items || []).some((it) => it.medicine_name?.toLowerCase().includes(q));
      return p.patient_name?.toLowerCase().includes(q) || p.doctor_name?.toLowerCase().includes(q) || inMeds;
    });
  }, [data?.prescriptions, search, doctorFilter]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pharmacy Orders"
        description="Dispense prescriptions directly from the earliest-expiring available batch with full dosage instructions"
      />

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <div className="relative min-w-[200px] flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <Input
            placeholder="Search patient, doctor, or medicine..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>
        <select
          value={doctorFilter}
          onChange={(e) => setDoctorFilter(e.target.value)}
          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
        >
          <option value="all">All Doctors</option>
          {doctorNames.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
        <span className="ml-auto text-xs text-slate-500 tabular-nums">{prescriptions.length} orders</span>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-3">
          {COLS.map((c) => <div key={c.id} className="h-80 animate-pulse rounded-lg border bg-white" />)}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {COLS.map((col) => {
            const items = prescriptions.filter((p) => p.status === col.id);
            return (
              <div key={col.id} className={`rounded-lg border border-slate-200 border-t-3 ${col.accent} bg-slate-50/70 min-h-[420px] flex flex-col`}>
                <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
                  <span className="text-xs font-semibold text-slate-900">{col.label}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                    {items.length}
                  </span>
                </div>
                <div className="p-3 space-y-3 flex-1">
                  {items.map((rx) => (
                    <div key={rx.id} className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-2xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[13px] font-semibold text-slate-900">{rx.patient_name}</div>
                          <div className="text-[11px] text-slate-500">{rx.doctor_name}</div>
                        </div>
                        <StatusPill status={rx.status} className="text-[10px]" />
                      </div>
                      <div className="space-y-1.5 text-[11px] text-slate-600 bg-slate-50 rounded p-2">
                        {(rx.items || []).map((it) => (
                          <div key={it.id} className="space-y-0.5">
                            <div className="flex justify-between gap-2">
                              <span className="truncate font-medium text-slate-800">• {it.medicine_name} {it.strength}</span>
                              <span className="font-mono shrink-0">{it.quantity_dispensed}/{it.quantity_prescribed}</span>
                            </div>
                            <div className="pl-2.5 text-[10px] font-mono text-teal-800">
                              {it.morning}-{it.afternoon}-{it.night} · {it.duration_days}d · {it.instructions || "As directed"}
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                        <span>{formatDateTime(rx.created_at)}</span>
                        <div className="flex items-center gap-1.5">
                          <a
                            href={buildPrescriptionWhatsAppLink(rx)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Send prescription timing & follow-up on WhatsApp"
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3 w-3" /> WA
                          </a>
                          {col.id !== "dispensed" && (
                            <Button size="sm" className="h-7 px-2.5 text-[11px] bg-teal-700 hover:bg-teal-800 text-white" onClick={() => setSelectedRx(rx)}>
                              <PackageCheck className="mr-1 h-3 w-3" /> Dispense
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {items.length === 0 && (
                    <div className="py-10 text-center text-xs text-slate-400 flex flex-col items-center gap-1">
                      <Pill className="h-5 w-5 text-slate-300" />
                      No orders in this stage
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DispenseDialog prescription={selectedRx} onClose={() => setSelectedRx(null)} />
    </div>
  );
}
