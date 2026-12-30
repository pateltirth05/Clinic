import { useQuery } from "@tanstack/react-query";
import { CalendarDays, FileText, MessageCircle } from "lucide-react";
import { api } from "@/lib/api";
import { buildPrescriptionWhatsAppLink, formatDate, formatDateTime } from "@/lib/format";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui-helpers";

export default function PrescriptionsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["prescriptions"],
    queryFn: async () => (await api.get("/prescriptions")).data,
  });

  const prescriptions = data?.prescriptions || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Prescriptions"
        description="Immutable historical snapshots of prescribed medicines with live dispensing status and WhatsApp care sharing"
      />

      {isLoading ? (
        <div className="h-64 animate-pulse rounded-lg border bg-white" />
      ) : prescriptions.length === 0 ? (
        <EmptyState icon={FileText} title="No prescriptions yet" description="Prescriptions created during doctor consultations will appear here." />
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
                      <div className="text-[10px] text-slate-500 font-mono">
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
              <div className="flex justify-end pt-1 border-t border-slate-100">
                <a
                  href={buildPrescriptionWhatsAppLink(pr)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3 w-3" /> Send Rx & Follow-up to WhatsApp
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
