import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

export function DispenseDialog({ prescription, onClose }) {
  const queryClient = useQueryClient();
  const [dispenseQtys, setDispenseQtys] = useState({});

  useEffect(() => {
    if (!prescription) return;
    const initial = {};
    for (const it of prescription.items || []) {
      const rem = Math.max(0, it.quantity_prescribed - it.quantity_dispensed);
      initial[it.id] = Math.min(rem, it.available_stock || 0);
    }
    setDispenseQtys(initial);
  }, [prescription]);

  const dispenseMutation = useMutation({
    mutationFn: (payload) => api.post("/pharmacy/dispense", payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["prescriptions"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      queryClient.invalidateQueries({ queryKey: ["movements"] });
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      onClose();
      toast.success(`Dispensed! Pharmacy invoice ${res.data.invoice.invoice_number} created (unpaid).`);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const handleConfirm = () => {
    const items = Object.entries(dispenseQtys).map(([prescription_item_id, quantity]) => ({
      prescription_item_id,
      quantity: Number(quantity) || 0,
    }));
    dispenseMutation.mutate({ prescription_id: prescription.id, items });
  };

  return (
    <Dialog open={Boolean(prescription)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Dispense Prescription</DialogTitle>
          <DialogDescription>
            {prescription?.patient_name} · Stock is automatically deducted from the earliest-expiring available batch.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 py-2">
          {(prescription?.items || []).map((it) => {
            const remaining = Math.max(0, it.quantity_prescribed - it.quantity_dispensed);
            return (
              <div key={it.id} className="rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0 space-y-1">
                  <div className="font-semibold text-slate-900">
                    {it.medicine_name} <span className="font-normal text-slate-500">{it.strength}</span>
                  </div>
                  {/* Highlighted label instructions for the pharmacist to write on the strip */}
                  <div className="inline-flex flex-wrap items-center gap-1.5 rounded bg-teal-50 border border-teal-100 px-2 py-0.5 text-[11px] font-medium text-teal-900">
                    <span className="font-mono font-semibold">{it.morning}-{it.afternoon}-{it.night}</span>
                    <span>· {it.duration_days}d</span>
                    <span>· {it.instructions || "As directed"}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Remaining: {remaining} · Available stock:{" "}
                    <span className={it.available_stock >= remaining ? "text-emerald-700 font-semibold" : "text-rose-600 font-semibold"}>
                      {it.available_stock}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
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
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleConfirm} disabled={dispenseMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">
            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
            {dispenseMutation.isPending ? "Dispensing..." : "Confirm Dispense & Create Invoice"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
