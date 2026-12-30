import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, FlaskConical, MessageCircle, Pill, Plus, Printer, Receipt, Search, Stethoscope } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency, formatDateTime, statusLabel } from "@/lib/format";
import { printInvoice } from "@/lib/print";
import { KpiCard, PageHeader, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

function buildWhatsAppLink(inv, paidOverride = null, method = null) {
  const digits = String(inv?.patient_phone || "").replace(/\D/g, "");
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const total = Number(inv?.total_amount || 0);
  const paid = paidOverride !== null ? Number(paidOverride) : Number(inv?.paid_amount || 0);
  const balance = Math.max(0, total - paid);
  const status = balance <= 0 ? "PAID" : paid > 0 ? "PARTIALLY PAID" : "UNPAID";

  const itemsText = (inv?.items || []).length > 0
    ? (inv.items || []).map((it) => `• ${it.description} x${it.quantity} — ${formatCurrency(it.total_price)}`).join("\n")
    : `• ${statusLabel(inv?.invoice_type)} charges — ${formatCurrency(total)}`;

  const msg = [
    `*Clinic Bundal — Payment Receipt*`,
    `Invoice: ${inv?.invoice_number}`,
    `Department: ${statusLabel(inv?.invoice_type)}`,
    `Patient: ${inv?.patient_name}`,
    `Date: ${formatDateTime(inv?.issued_at)}`,
    ``,
    `*Details:*`,
    itemsText,
    ``,
    `Total: ${formatCurrency(total)}`,
    `Paid: ${formatCurrency(paid)}${method ? ` (${method.toUpperCase()})` : ""}`,
    `Balance: ${formatCurrency(balance)}`,
    `Status: *${status}*`,
    ``,
    `Thank you for visiting Clinic Bundal!`,
  ].join("\n");

  return { url: `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, text: msg, phone };
}

export default function BillingPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [payInv, setPayInv] = useState(null);
  const [paySuccess, setPaySuccess] = useState(null);
  const [payForm, setPayForm] = useState({ amount: "", payment_method: "upi", transaction_reference: "" });
  const [expOpen, setExpOpen] = useState(false);
  const [expForm, setExpForm] = useState({ category: "Utilities", description: "", amount: "", payment_method: "bank_transfer" });

  const canSeeSummary = user?.role === "admin" || user?.role === "accountant";
  const roleScopeLabel =
    user?.role === "receptionist"
      ? "Consultation Billing"
      : user?.role === "pharmacist"
      ? "Pharmacy Billing"
      : user?.role === "lab_technician"
      ? "Laboratory Billing"
      : null;

  const { data: invData } = useQuery({
    queryKey: ["invoices", typeFilter],
    queryFn: async () => (await api.get("/billing/invoices", { params: typeFilter !== "all" ? { type: typeFilter } : {} })).data,
  });

  const { data: summaryData } = useQuery({
    queryKey: ["billing-summary"],
    enabled: canSeeSummary,
    queryFn: async () => (await api.get("/billing/summary")).data,
  });

  const { data: expData } = useQuery({
    queryKey: ["expenses"],
    enabled: canSeeSummary,
    queryFn: async () => (await api.get("/billing/expenses")).data,
  });

  const payMutation = useMutation({
    mutationFn: (payload) => api.post("/billing/payments", payload),
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      queryClient.invalidateQueries({ queryKey: ["billing-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      const newPaid = Number(payInv?.paid_amount || 0) + Number(vars.amount || 0);
      setPaySuccess(buildWhatsAppLink(payInv, newPaid, vars.payment_method));
      toast.success(`Payment recorded! Invoice status: ${res.data.invoiceStatus.replace("_", " ")}`);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const expMutation = useMutation({
    mutationFn: (payload) => api.post("/billing/expenses", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["billing-summary"] });
      setExpOpen(false);
      setExpForm({ category: "Utilities", description: "", amount: "", payment_method: "bank_transfer" });
      toast.success("Expense recorded");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const invoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = (invData?.invoices || []).filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoice_number?.toLowerCase().includes(q) ||
        inv.patient_name?.toLowerCase().includes(q) ||
        inv.patient_phone?.toLowerCase().includes(q)
      );
    });
    list = [...list].sort((a, b) => {
      if (sortBy === "amount_desc") return Number(b.total_amount) - Number(a.total_amount);
      if (sortBy === "balance_desc") return Number(b.balance) - Number(a.balance);
      if (sortBy === "oldest") return new Date(a.issued_at) - new Date(b.issued_at);
      return new Date(b.issued_at) - new Date(a.issued_at);
    });
    return list;
  }, [invData?.invoices, search, statusFilter, sortBy]);
  const summary = summaryData?.summary;
  const expenses = expData?.expenses || [];

  const allScoped = invData?.invoices || [];
  const scopedBilled = allScoped.reduce((s, i) => s + Number(i.total_amount || 0), 0);
  const scopedCollected = allScoped.reduce((s, i) => s + Number(i.paid_amount || 0), 0);
  const scopedBalance = allScoped.reduce((s, i) => s + Number(i.balance || 0), 0);
  const scopedUnpaidCount = allScoped.filter((i) => i.balance > 0).length;

  const openPay = (inv) => {
    setPayInv(inv);
    setPaySuccess(null);
    setPayForm({ amount: String(inv.balance), payment_method: "upi", transaction_reference: "" });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={roleScopeLabel || "Billing & Payments"}
        description={
          roleScopeLabel
            ? `Only ${roleScopeLabel.toLowerCase()} invoices are visible and collectible for your role`
            : "Department-separated revenue for consultations, pharmacy, and laboratory — supports partial payments"
        }
        actions={
          canSeeSummary && (
            <Button size="sm" variant="outline" className="h-9 text-xs" onClick={() => setExpOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Record Expense
            </Button>
          )
        }
      />

      {canSeeSummary && summary ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Consultation Collected" value={formatCurrency(summary.consultation.collected)} subtext={`Billed ${formatCurrency(summary.consultation.billed)}`} icon={Stethoscope} accent="teal" />
          <KpiCard label="Pharmacy Collected" value={formatCurrency(summary.pharmacy.collected)} subtext={`Billed ${formatCurrency(summary.pharmacy.billed)}`} icon={Pill} accent="sky" />
          <KpiCard label="Laboratory Collected" value={formatCurrency(summary.lab.collected)} subtext={`Billed ${formatCurrency(summary.lab.billed)}`} icon={FlaskConical} accent="amber" />
          <KpiCard label="Outstanding Balance" value={formatCurrency(summary.totalOutstanding)} subtext={`Net after expenses: ${formatCurrency(summary.netRevenue)}`} icon={Receipt} accent="rose" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Total Billed" value={formatCurrency(scopedBilled)} subtext={`${invoices.length} invoices`} icon={Receipt} accent="slate" />
          <KpiCard label="Total Collected" value={formatCurrency(scopedCollected)} subtext="Payments received" icon={CheckCircle2} accent="emerald" />
          <KpiCard label="Remaining Balance" value={formatCurrency(scopedBalance)} subtext={`${scopedUnpaidCount} pending invoices`} icon={CreditCard} accent="rose" />
          <KpiCard label="Department" value={roleScopeLabel?.replace(" Billing", "") || "Clinic"} subtext="Role-scoped collections" icon={user?.role === "pharmacist" ? Pill : user?.role === "lab_technician" ? FlaskConical : Stethoscope} accent="teal" />
        </div>
      )}

      <Tabs defaultValue="invoices">
        <TabsList>
          <TabsTrigger value="invoices" className="text-xs">Invoices ({invoices.length})</TabsTrigger>
          {canSeeSummary && <TabsTrigger value="expenses" className="text-xs">Expenses ({expenses.length})</TabsTrigger>}
        </TabsList>

        <TabsContent value="invoices" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
            {!roleScopeLabel && (
              <div className="flex flex-wrap gap-1">
                {["all", "consultation", "pharmacy", "lab"].map((t) => (
                  <button
                    key={t}
                    onClick={() => setTypeFilter(t)}
                    className={`rounded-full px-3 py-1 text-xs font-medium border capitalize ${
                      typeFilter === t ? "bg-teal-700 text-white border-teal-700" : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    {t === "all" ? "All" : t}
                  </button>
                ))}
              </div>
            )}
            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Search invoice #, patient, phone..."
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
              <option value="unpaid">Unpaid</option>
              <option value="partially_paid">Partially Paid</option>
              <option value="paid">Paid</option>
              <option value="refunded">Refunded</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="newest">Sort: Newest</option>
              <option value="oldest">Sort: Oldest</option>
              <option value="amount_desc">Sort: Highest Total</option>
              <option value="balance_desc">Sort: Highest Balance</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-slate-900">{inv.invoice_number}</div>
                      <div className="text-[10px] text-slate-400">{formatDateTime(inv.issued_at)}</div>
                    </td>
                    <td className="px-4 py-3 capitalize font-medium text-slate-700">{inv.invoice_type}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{inv.patient_name}</div>
                      <div className="text-[10px] text-slate-500">{inv.patient_phone}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold tabular-nums">{formatCurrency(inv.total_amount)}</td>
                    <td className="px-4 py-3 text-emerald-700 font-medium tabular-nums">{formatCurrency(inv.paid_amount)}</td>
                    <td className="px-4 py-3 font-semibold text-rose-700 tabular-nums">{formatCurrency(inv.balance)}</td>
                    <td className="px-4 py-3"><StatusPill status={inv.status} /></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        title="Print / Save invoice as PDF"
                        onClick={() => printInvoice(inv)}
                      >
                        <Printer className="h-3 w-3" />
                      </Button>
                      {inv.paid_amount > 0 && (
                        <a
                          href={buildWhatsAppLink(inv).url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Send receipt to patient WhatsApp"
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3 w-3" /> WhatsApp
                        </a>
                      )}
                      {inv.balance > 0 && inv.status !== "cancelled" && (
                        <Button size="sm" className="h-7 text-[11px] bg-teal-700 hover:bg-teal-800 text-white" onClick={() => openPay(inv)}>
                          <CreditCard className="mr-1 h-3 w-3" /> Collect
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {canSeeSummary && (
          <TabsContent value="expenses" className="mt-4">
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenses.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-2.5 tabular-nums text-slate-600">{String(e.expense_date).slice(0, 10)}</td>
                      <td className="px-4 py-2.5 font-medium">{e.category}</td>
                      <td className="px-4 py-2.5 text-slate-600">{e.description}</td>
                      <td className="px-4 py-2.5 capitalize text-slate-500">{e.payment_method?.replace("_", " ")}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-rose-700 tabular-nums">{formatCurrency(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </TabsContent>
        )}
      </Tabs>

      {/* Collect Payment Dialog */}
      <Dialog open={Boolean(payInv)} onOpenChange={(o) => { if (!o) { setPayInv(null); setPaySuccess(null); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{paySuccess ? "Payment Collected" : "Record Payment"}</DialogTitle>
            <DialogDescription>
              {paySuccess
                ? `Receipt ready to share with ${payInv?.patient_name} on WhatsApp.`
                : `${payInv?.invoice_number} · Balance due: ${formatCurrency(payInv?.balance)}`}
            </DialogDescription>
          </DialogHeader>

          {paySuccess ? (
            <div className="space-y-3 py-1">
              <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 font-medium">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                Payment recorded successfully. Share the receipt below with the patient.
              </div>
              <pre className="whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 text-[11px] font-sans text-slate-700 max-h-48 overflow-y-auto leading-relaxed">
                {paySuccess.text}
              </pre>
              <div className="flex flex-col gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 text-xs"
                  onClick={() => printInvoice(payInv, Number(payInv?.paid_amount || 0) + Number(payForm.amount || 0))}
                >
                  <Printer className="mr-1.5 h-4 w-4" /> Print / Save Receipt PDF
                </Button>
                <a
                  href={paySuccess.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-[#25D366] hover:bg-[#1fb858] px-4 text-xs font-semibold text-white transition-colors"
                >
                  <MessageCircle className="h-4 w-4" /> Send Receipt to Patient WhatsApp
                </a>
                <Button variant="outline" size="sm" onClick={() => { setPayInv(null); setPaySuccess(null); }}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                payMutation.mutate({ invoice_id: payInv.id, amount: Number(payForm.amount), payment_method: payForm.payment_method, transaction_reference: payForm.transaction_reference });
              }}
              className="space-y-3"
            >
              <div>
                <Label className="text-xs">Amount (INR) *</Label>
                <Input type="number" step="0.01" required max={payInv?.balance} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="mt-1 h-9 text-xs tabular-nums" />
              </div>
              <div>
                <Label className="text-xs">Payment Method</Label>
                <select value={payForm.payment_method} onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })} className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2.5 text-xs">
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <Label className="text-xs">Reference # (Optional)</Label>
                <Input value={payForm.transaction_reference} onChange={(e) => setPayForm({ ...payForm, transaction_reference: e.target.value })} placeholder="UPI / POS reference" className="mt-1 h-9 text-xs" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setPayInv(null)}>Cancel</Button>
                <Button type="submit" disabled={payMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">Save Payment</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Record Expense Dialog */}
      <Dialog open={expOpen} onOpenChange={setExpOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Record Clinic Expense</DialogTitle></DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); expMutation.mutate({ ...expForm, amount: Number(expForm.amount) }); }} className="space-y-3">
            <div><Label className="text-xs">Category</Label><Input value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div><Label className="text-xs">Description *</Label><Input required value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div><Label className="text-xs">Amount *</Label><Input required type="number" step="0.01" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setExpOpen(false)}>Cancel</Button>
              <Button type="submit" className="bg-teal-700 hover:bg-teal-800 text-white">Save Expense</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
