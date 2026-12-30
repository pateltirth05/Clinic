import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PackageCheck, Plus, Search, Trash2 } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

export default function PurchasesPage() {
  const queryClient = useQueryClient();
  const [poOpen, setPoOpen] = useState(false);
  const [supOpen, setSupOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  const [poForm, setPoForm] = useState({
    supplier_id: "",
    expected_date: "",
    notes: "",
    items: [{ medicine_id: "", quantity: 50, purchase_price: 10 }],
  });

  const [supForm, setSupForm] = useState({
    name: "",
    contact_person: "",
    phone: "",
    email: "",
    gst_number: "",
  });

  const { data: poData } = useQuery({
    queryKey: ["purchases"],
    queryFn: async () => (await api.get("/pharmacy/purchases")).data,
  });

  const { data: supData } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => (await api.get("/pharmacy/suppliers")).data,
  });

  const { data: medsData } = useQuery({
    queryKey: ["medicines"],
    queryFn: async () => (await api.get("/pharmacy/medicines")).data,
  });

  const receiveMutation = useMutation({
    mutationFn: (id) => api.post(`/pharmacy/purchases/${id}/receive`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchases"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["movements"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Goods received! Medicine batches and stock movements updated.");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const createPoMutation = useMutation({
    mutationFn: (payload) => api.post("/pharmacy/purchases", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchases"] });
      setPoOpen(false);
      toast.success("Purchase order created! Click 'Receive Goods' when stock arrives.");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const createSupMutation = useMutation({
    mutationFn: (payload) => api.post("/pharmacy/suppliers", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      setSupOpen(false);
      setSupForm({ name: "", contact_person: "", phone: "", email: "", gst_number: "" });
      toast.success("Supplier added");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const purchaseOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = (poData?.purchaseOrders || []).filter((po) => {
      if (statusFilter !== "all" && po.status !== statusFilter) return false;
      if (!q) return true;
      const inItems = (po.items || []).some((i) => i.medicine_name?.toLowerCase().includes(q));
      return po.order_number?.toLowerCase().includes(q) || po.supplier_name?.toLowerCase().includes(q) || inItems;
    });
    return [...list].sort((a, b) => {
      if (sortBy === "amount_desc") return Number(b.total_amount) - Number(a.total_amount);
      return new Date(b.created_at) - new Date(a.created_at);
    });
  }, [poData?.purchaseOrders, search, statusFilter, sortBy]);
  const suppliers = supData?.suppliers || [];
  const medicines = medsData?.medicines || [];

  const openNewPo = () => {
    setPoForm({
      supplier_id: suppliers[0]?.id || "",
      expected_date: "",
      notes: "",
      items: [{ medicine_id: medicines[0]?.id || "", quantity: 50, purchase_price: 10 }],
    });
    setPoOpen(true);
  };

  const poTotal = poForm.items.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.purchase_price) || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchases & Suppliers"
        description="Create purchase orders and receive goods directly into FEFO batch inventory"
        actions={
          <>
            <Button size="sm" variant="outline" className="h-9 text-xs" onClick={() => setSupOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Supplier
            </Button>
            <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white h-9 text-xs" onClick={openNewPo}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> New Purchase Order
            </Button>
          </>
        }
      />

      <SectionCard
        title="Purchase Orders"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
              <Input placeholder="Search PO # or supplier..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-7 w-44 pl-7 text-xs" />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs">
              <option value="all">All Statuses</option>
              <option value="ordered">Ordered</option>
              <option value="received">Received</option>
              <option value="draft">Draft</option>
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs">
              <option value="newest">Sort: Newest</option>
              <option value="amount_desc">Sort: Highest Total</option>
            </select>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">PO #</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchaseOrders.map((po) => (
                <tr key={po.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900">{po.order_number}</td>
                  <td className="px-4 py-3 font-medium text-slate-800">{po.supplier_name}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {(po.items || []).map((i) => `${i.medicine_name} (${i.quantity})`).join(", ")}
                  </td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{formatCurrency(po.total_amount)}</td>
                  <td className="px-4 py-3"><StatusPill status={po.status} /></td>
                  <td className="px-4 py-3 text-right">
                    {po.status === "ordered" && (
                      <Button size="sm" className="h-7 text-[11px] bg-teal-700 hover:bg-teal-800 text-white" onClick={() => receiveMutation.mutate(po.id)} disabled={receiveMutation.isPending}>
                        <PackageCheck className="mr-1 h-3 w-3" /> Receive Goods
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Approved Suppliers">
        <div className="grid gap-4 p-4 md:grid-cols-3">
          {suppliers.map((s) => (
            <div key={s.id} className="rounded-lg border border-slate-200 p-4 text-xs space-y-1">
              <div className="font-semibold text-slate-900 text-sm">{s.name}</div>
              <div className="text-slate-600">{s.contact_person} · {s.phone}</div>
              <div className="text-slate-500">{s.email}</div>
              <div className="text-[11px] text-slate-400 pt-1">GST: {s.gst_number || "—"}</div>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* New Purchase Order Modal */}
      <Dialog open={poOpen} onOpenChange={setPoOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Purchase Order</DialogTitle>
            <DialogDescription>Order stock from a supplier. Receiving the PO automatically creates medicine batches.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createPoMutation.mutate({
                ...poForm,
                expected_date: poForm.expected_date || null,
                items: poForm.items.filter((i) => i.medicine_id && i.quantity > 0).map((i) => ({
                  medicine_id: i.medicine_id,
                  quantity: Number(i.quantity),
                  purchase_price: Number(i.purchase_price),
                })),
              });
            }}
            className="space-y-3.5"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Supplier *</Label>
                <select required value={poForm.supplier_id} onChange={(e) => setPoForm({ ...poForm, supplier_id: e.target.value })} className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs">
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <Label className="text-xs">Expected Delivery</Label>
                <Input type="date" value={poForm.expected_date} onChange={(e) => setPoForm({ ...poForm, expected_date: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Order Items</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setPoForm({ ...poForm, items: [...poForm.items, { medicine_id: medicines[0]?.id || "", quantity: 50, purchase_price: 10 }] })}
                >
                  <Plus className="mr-1 h-3 w-3" /> Add Row
                </Button>
              </div>
              {poForm.items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    required
                    value={it.medicine_id}
                    onChange={(e) => {
                      const items = [...poForm.items];
                      items[idx].medicine_id = e.target.value;
                      setPoForm({ ...poForm, items });
                    }}
                    className="col-span-6 h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                  >
                    {medicines.map((m) => <option key={m.id} value={m.id}>{m.name} {m.strength}</option>)}
                  </select>
                  <Input
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={it.quantity}
                    onChange={(e) => {
                      const items = [...poForm.items];
                      items[idx].quantity = e.target.value;
                      setPoForm({ ...poForm, items });
                    }}
                    className="col-span-2 h-8 text-xs"
                  />
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Price"
                    value={it.purchase_price}
                    onChange={(e) => {
                      const items = [...poForm.items];
                      items[idx].purchase_price = e.target.value;
                      setPoForm({ ...poForm, items });
                    }}
                    className="col-span-3 h-8 text-xs"
                  />
                  <button
                    type="button"
                    disabled={poForm.items.length === 1}
                    onClick={() => setPoForm({ ...poForm, items: poForm.items.filter((_, i) => i !== idx) })}
                    className="col-span-1 text-rose-500 disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t text-xs">
              <span className="text-slate-500">Estimated Total: <span className="font-semibold text-slate-900 tabular-nums">{formatCurrency(poTotal)}</span></span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setPoOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createPoMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">Create PO</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Supplier Modal */}
      <Dialog open={supOpen} onOpenChange={setSupOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Add Supplier</DialogTitle></DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); createSupMutation.mutate(supForm); }} className="space-y-3">
            <div><Label className="text-xs">Supplier Name *</Label><Input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div><Label className="text-xs">Contact Person</Label><Input value={supForm.contact_person} onChange={(e) => setSupForm({ ...supForm, contact_person: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label className="text-xs">Phone</Label><Input type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="Enter a valid 10-digit mobile number" placeholder="98XXXXXXXX" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} className="mt-1 h-9 text-xs" /></div>
              <div><Label className="text-xs">GST #</Label><Input value={supForm.gst_number} onChange={(e) => setSupForm({ ...supForm, gst_number: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            </div>
            <div><Label className="text-xs">Email</Label><Input type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setSupOpen(false)}>Cancel</Button>
              <Button type="submit" className="bg-teal-700 hover:bg-teal-800 text-white">Save Supplier</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
