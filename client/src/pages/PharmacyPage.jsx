import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MessageCircle, PackageCheck, Pill } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { buildPrescriptionWhatsAppLink, formatDateTime } from "@/lib/format";
import { PageHeader, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

const COLS = [
  { id: "pending", label: "New Prescription", accent: "border-t-amber-500" },
  { id: "partially_dispensed", label: "Partially Dispensed", accent: "border-t-sky-500" },
  { id: "dispensed", label: "Dispensed", accent: "border-t-emerald-500" },
];

export default function PharmacyPage() {
  const queryClient = useQueryClient();
  const [selectedRx, setSelectedRx] = useState(null);
  const [dispenseQtys, setDispenseQtys] = useState({});

  const { data, isLoading } = useQuery({
    queryKey: ["prescriptions"],
    queryFn: async () => (await api.get("/prescriptions")).data,
  });

  const dispenseMutation = useMutation({
    mutationFn: (payload) => api.post("/pharmacy/dispense", payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["prescriptions"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      queryClient.invalidateQueries({ queryKey: ["movements"] });
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setSelectedRx(null);
      toast.success(`Dispensed! Pharmacy invoice ${res.data.invoice.invoice_number} created (unpaid).`);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const openDispense = (rx) => {
    const initial = {};
    for (const it of rx.items || []) {
      const rem = Math.max(0, it.quantity_prescribed - it.quantity_dispensed);
      initial[it.id] = Math.min(rem, it.available_stock || 0);
    }
    setDispenseQtys(initial);
    setSelectedRx(rx);
  };

  const handleConfirmDispense = () => {
    const items = Object.entries(dispenseQtys).map(([prescription_item_id, quantity]) => ({
      prescription_item_id,
      quantity: Number(quantity) || 0,
    }));
    dispenseMutation.mutate({ prescription_id: selectedRx.id, items });
  };

  const prescriptions = data?.prescriptions || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pharmacy Orders"
        description="FEFO batch-aware prescription dispensing — automatically deducts earliest-expiry stock and creates an unpaid pharmacy invoice"
      />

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
                      <div className="space-y-1 text-[11px] text-slate-600 bg-slate-50 rounded p-2">
                        {(rx.items || []).map((it) => (
                          <div key={it.id} className="flex justify-between gap-2">
                            <span className="truncate">• {it.medicine_name} {it.strength}</span>
                            <span className="font-mono shrink-0">{it.quantity_dispensed}/{it.quantity_prescribed}</span>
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
                            <Button size="sm" className="h-7 px-2.5 text-[11px] bg-teal-700 hover:bg-teal-800 text-white" onClick={() => openDispense(rx)}>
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

      {/* FEFO Dispensing Dialog */}
      <Dialog open={Boolean(selectedRx)} onOpenChange={(o) => !o && setSelectedRx(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Dispense Prescription (FEFO)</DialogTitle>
            <DialogDescription>
              {selectedRx?.patient_name} · Stock is automatically deducted from the earliest-expiring available batch.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5 py-2">
            {(selectedRx?.items || []).map((it) => {
              const remaining = Math.max(0, it.quantity_prescribed - it.quantity_dispensed);
              return (
                <div key={it.id} className="rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{it.medicine_name} {it.strength}</div>
                    <div className="text-[11px] text-slate-500">
                      Remaining: {remaining} · Available unexpired stock: <span className={it.available_stock >= remaining ? "text-emerald-700 font-semibold" : "text-rose-600 font-semibold"}>{it.available_stock}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">Qty:</span>
                    <Input
                      type="number"
                      min="0"
                      max={Math.min(remaining, it.available_stock || 0)}
                      value={dispenseQtys[it.id] ?? 0}
                      onChange={(e) => setDispenseQtys({ ...dispenseQtys, [it.id]: e.target.value })}
                      className="h-8 w-16 text-xs text-center tabular-nums"
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setSelectedRx(null)}>Cancel</Button>
            <Button onClick={handleConfirmDispense} disabled={dispenseMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              {dispenseMutation.isPending ? "Dispensing..." : "Confirm Dispense & Create Invoice"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
