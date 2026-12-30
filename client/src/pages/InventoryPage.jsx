import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, PackagePlus, Plus, Search } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { PageHeader, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

function oneYearLater() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

export default function InventoryPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const [addMedOpen, setAddMedOpen] = useState(false);
  const [addBatchOpen, setAddBatchOpen] = useState(false);

  const [medForm, setMedForm] = useState({
    name: "",
    generic_name: "",
    strength: "",
    dosage_form: "Tablet",
    unit: "strip",
    reorder_level: 15,
    initial_qty: "",
    initial_batch: "",
    initial_expiry: oneYearLater(),
    purchase_price: "",
    selling_price: "",
  });

  const [batchForm, setBatchForm] = useState({
    medicine_id: "",
    supplier_id: "",
    batch_number: "",
    expiry_date: oneYearLater(),
    purchase_price: "",
    selling_price: "",
    quantity_received: "",
  });

  const { data: medsData } = useQuery({
    queryKey: ["medicines", search],
    queryFn: async () => (await api.get("/pharmacy/medicines", { params: search ? { search } : {} })).data,
  });

  const { data: batchesData } = useQuery({
    queryKey: ["batches"],
    queryFn: async () => (await api.get("/pharmacy/batches")).data,
  });

  const { data: movData } = useQuery({
    queryKey: ["movements"],
    queryFn: async () => (await api.get("/pharmacy/movements")).data,
  });

  const { data: supData } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => (await api.get("/pharmacy/suppliers")).data,
  });

  const addMedMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await api.post("/pharmacy/medicines", {
        name: payload.name,
        generic_name: payload.generic_name,
        strength: payload.strength,
        dosage_form: payload.dosage_form,
        unit: payload.unit,
        reorder_level: Number(payload.reorder_level) || 10,
      });
      const qty = Number(payload.initial_qty);
      if (qty > 0) {
        await api.post("/pharmacy/batches", {
          medicine_id: res.data.medicine.id,
          batch_number: payload.initial_batch?.trim() || `OPEN-${Date.now().toString().slice(-5)}`,
          expiry_date: payload.initial_expiry || oneYearLater(),
          purchase_price: Number(payload.purchase_price) || 0,
          selling_price: Number(payload.selling_price) || 0,
          quantity_received: qty,
        });
      }
      return res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      queryClient.invalidateQueries({ queryKey: ["movements"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setAddMedOpen(false);
      setMedForm({
        name: "",
        generic_name: "",
        strength: "",
        dosage_form: "Tablet",
        unit: "strip",
        reorder_level: 15,
        initial_qty: "",
        initial_batch: "",
        initial_expiry: oneYearLater(),
        purchase_price: "",
        selling_price: "",
      });
      toast.success("Medicine saved!");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const addBatchMutation = useMutation({
    mutationFn: (payload) =>
      api.post("/pharmacy/batches", {
        ...payload,
        supplier_id: payload.supplier_id || null,
        purchase_price: Number(payload.purchase_price) || 0,
        selling_price: Number(payload.selling_price) || 0,
        quantity_received: Number(payload.quantity_received),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      queryClient.invalidateQueries({ queryKey: ["movements"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setAddBatchOpen(false);
      setBatchForm({ medicine_id: "", supplier_id: "", batch_number: "", expiry_date: oneYearLater(), purchase_price: "", selling_price: "", quantity_received: "" });
      toast.success("Stock batch added & recorded in stock movements!");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const medicines = useMemo(() => {
    let list = (medsData?.medicines || []).filter((m) => {
      const low = Number(m.available_stock) <= Number(m.reorder_level);
      if (stockFilter === "low") return low;
      if (stockFilter === "in_stock") return !low;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === "stock_asc") return Number(a.available_stock) - Number(b.available_stock);
      if (sortBy === "price_desc") return Number(b.selling_price) - Number(a.selling_price);
      return (a.name || "").localeCompare(b.name || "");
    });
  }, [medsData?.medicines, stockFilter, sortBy]);
  const batches = batchesData?.batches || [];
  const movements = movData?.movements || [];
  const suppliers = supData?.suppliers || [];

  const openAddStockFor = (med) => {
    setBatchForm({
      medicine_id: med.id,
      supplier_id: suppliers[0]?.id || "",
      batch_number: `B-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900 + 100))}`,
      expiry_date: oneYearLater(),
      purchase_price: "",
      selling_price: med.selling_price ? String(med.selling_price) : "",
      quantity_received: "50",
    });
    setAddBatchOpen(true);
  };

  const isExpiringSoon = (dateStr) => {
    const diffDays = (new Date(dateStr).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    return diffDays <= 45;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Medicine Inventory (FEFO)"
        description="Batch-tracked inventory — add stock batches to increase available quantity and track expiry dates"
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              className="h-9 text-xs"
              onClick={() => {
                setBatchForm({
                  medicine_id: medicines[0]?.id || "",
                  supplier_id: suppliers[0]?.id || "",
                  batch_number: `B-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900 + 100))}`,
                  expiry_date: oneYearLater(),
                  purchase_price: "",
                  selling_price: "",
                  quantity_received: "50",
                });
                setAddBatchOpen(true);
              }}
            >
              <PackagePlus className="mr-1.5 h-3.5 w-3.5" /> Add Stock Batch
            </Button>
            <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white h-9 text-xs" onClick={() => setAddMedOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Medicine
            </Button>
          </>
        }
      />

      <Tabs defaultValue="catalogue">
        <TabsList>
          <TabsTrigger value="catalogue" className="text-xs">Catalogue ({medicines.length})</TabsTrigger>
          <TabsTrigger value="batches" className="text-xs">Batches FEFO ({batches.length})</TabsTrigger>
          <TabsTrigger value="movements" className="text-xs">Stock Movements ({movements.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="catalogue" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <Input placeholder="Search medicines..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-8 pl-8 text-xs" />
            </div>
            <select value={stockFilter} onChange={(e) => setStockFilter(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs">
              <option value="all">All Stock Levels</option>
              <option value="low">Low Stock Only</option>
              <option value="in_stock">In Stock Only</option>
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs">
              <option value="name">Sort: Name A–Z</option>
              <option value="stock_asc">Sort: Lowest Stock First</option>
              <option value="price_desc">Sort: Highest Price</option>
            </select>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Strength / Form</th>
                  <th className="px-4 py-3">Available</th>
                  <th className="px-4 py-3">Reorder</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {medicines.map((m) => {
                  const low = Number(m.available_stock) <= Number(m.reorder_level);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{m.name}</div>
                        <div className="text-[10px] text-slate-500">{m.generic_name} · {m.brand_name}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{m.category_name || "—"}</td>
                      <td className="px-4 py-2.5 text-slate-600">{m.strength} · {m.dosage_form}</td>
                      <td className="px-4 py-2.5 font-semibold tabular-nums">{m.available_stock}</td>
                      <td className="px-4 py-2.5 text-slate-500 tabular-nums">{m.reorder_level}</td>
                      <td className="px-4 py-2.5 tabular-nums">{formatCurrency(m.selling_price)}</td>
                      <td className="px-4 py-2.5">
                        {low ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700">
                            <AlertTriangle className="h-3 w-3" /> Low Stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                            In Stock
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => openAddStockFor(m)}>
                          <PackagePlus className="mr-1 h-3 w-3" /> Add Stock
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="batches" className="mt-4">
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Batch #</th>
                  <th className="px-4 py-3">Medicine</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Expiry Date</th>
                  <th className="px-4 py-3">Avail / Recv</th>
                  <th className="px-4 py-3">Selling Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.map((b) => {
                  const expiring = isExpiringSoon(b.expiry_date) && b.quantity_available > 0;
                  return (
                    <tr key={b.id} className={expiring ? "bg-amber-50/40" : "hover:bg-slate-50/70"}>
                      <td className="px-4 py-2.5 font-mono font-medium">{b.batch_number}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{b.medicine_name} {b.strength}</td>
                      <td className="px-4 py-2.5 text-slate-600">{b.supplier_name || "—"}</td>
                      <td className="px-4 py-2.5 tabular-nums">
                        <span className={expiring ? "text-amber-800 font-semibold" : "text-slate-700"}>
                          {String(b.expiry_date).slice(0, 10)}
                        </span>
                        {expiring && <span className="ml-1.5 text-[10px] text-amber-700 font-medium">(Soon)</span>}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums font-medium">{b.quantity_available} / {b.quantity_received}</td>
                      <td className="px-4 py-2.5 tabular-nums">{formatCurrency(b.selling_price)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="movements" className="mt-4">
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Medicine / Batch</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Qty</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{formatDateTime(m.created_at)}</td>
                    <td className="px-4 py-2.5 font-medium">{m.medicine_name} <span className="text-slate-400 font-mono text-[10px]">({m.batch_number})</span></td>
                    <td className="px-4 py-2.5"><StatusPill status={m.movement_type} /></td>
                    <td className={`px-4 py-2.5 font-semibold tabular-nums ${m.direction === "in" ? "text-emerald-700" : "text-rose-700"}`}>
                      {m.direction === "in" ? `+${m.quantity}` : `-${m.quantity}`}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{m.reason || "—"}</td>
                    <td className="px-4 py-2.5 text-slate-500">{m.performed_by_name || "System"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      {/* Add Medicine (with optional opening stock batch!) */}
      <Dialog open={addMedOpen} onOpenChange={setAddMedOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Medicine</DialogTitle>
            <DialogDescription>Optionally enter opening stock below so it’s immediately available for dispensing.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); addMedMutation.mutate(medForm); }} className="space-y-3">
            <div>
              <Label className="text-xs">Medicine Name *</Label>
              <Input required value={medForm.name} onChange={(e) => setMedForm({ ...medForm, name: e.target.value })} className="mt-1 h-9 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Generic Name</Label>
                <Input value={medForm.generic_name} onChange={(e) => setMedForm({ ...medForm, generic_name: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Strength</Label>
                <Input value={medForm.strength} onChange={(e) => setMedForm({ ...medForm, strength: e.target.value })} placeholder="500mg" className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Form</Label>
                <Input value={medForm.dosage_form} onChange={(e) => setMedForm({ ...medForm, dosage_form: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Reorder Level</Label>
                <Input type="number" value={medForm.reorder_level} onChange={(e) => setMedForm({ ...medForm, reorder_level: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Opening Stock Batch (Optional)</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Initial Quantity</Label>
                  <Input type="number" min="0" placeholder="e.g. 100" value={medForm.initial_qty} onChange={(e) => setMedForm({ ...medForm, initial_qty: e.target.value })} className="mt-1 h-9 text-xs" />
                </div>
                <div>
                  <Label className="text-xs">Batch #</Label>
                  <Input placeholder="e.g. B-2026-101" value={medForm.initial_batch} onChange={(e) => setMedForm({ ...medForm, initial_batch: e.target.value })} className="mt-1 h-9 text-xs" />
                </div>
                <div>
                  <Label className="text-xs">Purchase Price (₹)</Label>
                  <Input type="number" step="0.01" placeholder="10.00" value={medForm.purchase_price} onChange={(e) => setMedForm({ ...medForm, purchase_price: e.target.value })} className="mt-1 h-9 text-xs" />
                </div>
                <div>
                  <Label className="text-xs">Selling Price (₹)</Label>
                  <Input type="number" step="0.01" placeholder="15.00" value={medForm.selling_price} onChange={(e) => setMedForm({ ...medForm, selling_price: e.target.value })} className="mt-1 h-9 text-xs" />
                </div>
                <div className="col-span-2">
                  <Label className="text-xs">Expiry Date</Label>
                  <Input type="date" value={medForm.initial_expiry} onChange={(e) => setMedForm({ ...medForm, initial_expiry: e.target.value })} className="mt-1 h-9 text-xs" />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAddMedOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={addMedMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">Save Medicine</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Stock Batch Dialog */}
      <Dialog open={addBatchOpen} onOpenChange={setAddBatchOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Stock Batch</DialogTitle>
            <DialogDescription>Adds unexpired stock directly to FEFO inventory and records a purchase stock movement.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); addBatchMutation.mutate(batchForm); }} className="space-y-3">
            <div>
              <Label className="text-xs">Medicine *</Label>
              <select
                required
                value={batchForm.medicine_id}
                onChange={(e) => setBatchForm({ ...batchForm, medicine_id: e.target.value })}
                className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs"
              >
                <option value="">Select medicine...</option>
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} {m.strength}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Batch Number *</Label>
                <Input required value={batchForm.batch_number} onChange={(e) => setBatchForm({ ...batchForm, batch_number: e.target.value })} className="mt-1 h-9 text-xs font-mono" />
              </div>
              <div>
                <Label className="text-xs">Quantity *</Label>
                <Input required type="number" min="1" value={batchForm.quantity_received} onChange={(e) => setBatchForm({ ...batchForm, quantity_received: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Purchase Price (₹) *</Label>
                <Input required type="number" step="0.01" value={batchForm.purchase_price} onChange={(e) => setBatchForm({ ...batchForm, purchase_price: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Selling Price (₹) *</Label>
                <Input required type="number" step="0.01" value={batchForm.selling_price} onChange={(e) => setBatchForm({ ...batchForm, selling_price: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Expiry Date *</Label>
                <Input required type="date" value={batchForm.expiry_date} onChange={(e) => setBatchForm({ ...batchForm, expiry_date: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Supplier</Label>
                <select value={batchForm.supplier_id} onChange={(e) => setBatchForm({ ...batchForm, supplier_id: e.target.value })} className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs">
                  <option value="">None / Direct</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAddBatchOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={addBatchMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">Add Stock Batch</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
