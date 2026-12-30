import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileUp, FlaskConical, Search, Sparkles, TestTube } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { PageHeader, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

export default function LaboratoryPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [reportItem, setReportItem] = useState(null);
  const [summary, setSummary] = useState("");
  const [paramLine, setParamLine] = useState("Hemoglobin|13.2|g/dL|12.0-16.0|normal");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [testSearch, setTestSearch] = useState("");
  const [testCat, setTestCat] = useState("all");

  const { data: ordersData } = useQuery({
    queryKey: ["lab-orders"],
    queryFn: async () => (await api.get("/lab/orders")).data,
  });

  const { data: testsData } = useQuery({
    queryKey: ["lab-tests"],
    queryFn: async () => (await api.get("/lab/tests")).data,
  });

  const collectMutation = useMutation({
    mutationFn: (orderId) => api.post(`/lab/orders/${orderId}/collect-sample`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lab-orders"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Sample collected & sample barcode assigned");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const uploadReportMutation = useMutation({
    mutationFn: ({ itemId, payload }) => api.post(`/lab/order-items/${itemId}/report`, payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["lab-orders"] });
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setReportItem(null);
      setSummary("");
      toast.success(
        res.data.invoice
          ? `Report saved & lab invoice ${res.data.invoice.invoice_number} generated (unpaid).`
          : "Report uploaded with AI explanation summary."
      );
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const reviewMutation = useMutation({
    mutationFn: (reportId) => api.post(`/lab/reports/${reportId}/review`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lab-orders"] });
      toast.success("Report marked reviewed by doctor");
    },
  });

  const handleUploadSubmit = (e) => {
    e.preventDefault();
    const extracted = paramLine
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [test, value, unit, range, flag] = l.split("|").map((s) => s.trim());
        return { test, value, unit: unit || "", range: range || "", flag: ["normal", "high", "low"].includes(flag) ? flag : "normal" };
      });
    uploadReportMutation.mutate({
      itemId: reportItem.id,
      payload: { report_summary: summary, extracted_values: extracted, generate_ai_explanation: true },
    });
  };

  const orders = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = (ordersData?.orders || []).filter((lo) => {
      if (statusFilter !== "all" && lo.status !== statusFilter) return false;
      if (!q) return true;
      const inTests = (lo.items || []).some((it) => it.test_name?.toLowerCase().includes(q));
      return lo.patient_name?.toLowerCase().includes(q) || lo.doctor_name?.toLowerCase().includes(q) || inTests;
    });
    return [...list].sort((a, b) =>
      sortBy === "oldest"
        ? new Date(a.ordered_at) - new Date(b.ordered_at)
        : new Date(b.ordered_at) - new Date(a.ordered_at)
    );
  }, [ordersData?.orders, search, statusFilter, sortBy]);

  const testCategories = useMemo(
    () => Array.from(new Set((testsData?.tests || []).map((t) => t.category).filter(Boolean))).sort(),
    [testsData?.tests]
  );

  const tests = useMemo(() => {
    const q = testSearch.trim().toLowerCase();
    return (testsData?.tests || []).filter((t) => {
      if (testCat !== "all" && t.category !== testCat) return false;
      if (!q) return true;
      return t.name?.toLowerCase().includes(q) || t.category?.toLowerCase().includes(q);
    });
  }, [testsData?.tests, testSearch, testCat]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Laboratory"
        description="Sample collection, diagnostic processing, report uploads, and informational AI report explanations"
      />

      <Tabs defaultValue="orders">
        <TabsList>
          <TabsTrigger value="orders" className="text-xs">Lab Orders ({orders.length})</TabsTrigger>
          <TabsTrigger value="catalogue" className="text-xs">Test Catalogue ({tests.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="orders" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative min-w-[200px] flex-1 max-w-sm">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <Input placeholder="Search patient, doctor, or test..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-8 pl-8 text-xs" />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs">
              <option value="all">All Statuses</option>
              <option value="ordered">Ordered</option>
              <option value="sample_collected">Sample Collected</option>
              <option value="processing">Processing</option>
              <option value="completed">Completed</option>
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs">
              <option value="newest">Sort: Newest</option>
              <option value="oldest">Sort: Oldest</option>
            </select>
          </div>
          {orders.map((lo) => (
            <div key={lo.id} className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50/70 px-4 py-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{lo.patient_name}</div>
                  <div className="text-[11px] text-slate-500">Ordered by {lo.doctor_name} · {formatDateTime(lo.ordered_at)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status={lo.status} />
                  {(user?.role === "admin" || user?.role === "lab_technician") && lo.status === "ordered" && (
                    <Button size="sm" className="h-7 text-[11px] bg-sky-600 hover:bg-sky-700 text-white" onClick={() => collectMutation.mutate(lo.id)}>
                      <TestTube className="mr-1 h-3 w-3" /> Collect Sample
                    </Button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-100 p-4 space-y-3">
                {(lo.items || []).map((it) => (
                  <div key={it.id} className="pt-3 first:pt-0 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-900">{it.test_name}</span>
                        <span className="ml-2 text-slate-500 tabular-nums">{formatCurrency(it.price)}</span>
                        {it.sample_code && <span className="ml-2 font-mono text-[10px] bg-slate-100 px-1.5 py-0.5 rounded">{it.sample_code}</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusPill status={it.status} />
                        {(user?.role === "admin" || user?.role === "lab_technician") && it.status !== "completed" && (
                          <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setReportItem(it)}>
                            <FileUp className="mr-1 h-3 w-3" /> Upload Report
                          </Button>
                        )}
                        {(user?.role === "admin" || user?.role === "doctor") && it.report_id && it.report_status === "pending_review" && (
                          <Button size="sm" className="h-7 text-[11px] bg-teal-700 text-white" onClick={() => reviewMutation.mutate(it.report_id)}>
                            <CheckCircle2 className="mr-1 h-3 w-3" /> Mark Reviewed
                          </Button>
                        )}
                      </div>
                    </div>

                    {it.report_summary && (
                      <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
                        <div className="font-medium text-slate-800">{it.report_summary}</div>
                        {it.ai_explanation && (
                          <div className="flex gap-2 rounded border border-teal-200 bg-teal-50/70 p-2.5 text-[11px] text-teal-900">
                            <Sparkles className="h-3.5 w-3.5 text-teal-700 shrink-0 mt-0.5" />
                            <div><span className="font-semibold">AI Assistant (Informational only): </span>{it.ai_explanation}</div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="catalogue" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
            <div className="relative min-w-[200px] flex-1 max-w-sm">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <Input placeholder="Search test name..." value={testSearch} onChange={(e) => setTestSearch(e.target.value)} className="h-8 pl-8 text-xs" />
            </div>
            <select value={testCat} onChange={(e) => setTestCat(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs">
              <option value="all">All Categories</option>
              {testCategories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Test Name</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Sample Type</th>
                  <th className="px-4 py-3">Preparation</th>
                  <th className="px-4 py-3 text-right">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tests.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 flex items-center gap-2">
                      <FlaskConical className="h-3.5 w-3.5 text-teal-700" /> {t.name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{t.category}</td>
                    <td className="px-4 py-2.5 text-slate-600">{t.sample_type}</td>
                    <td className="px-4 py-2.5 text-slate-500">{t.preparation_instructions}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatCurrency(t.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(reportItem)} onOpenChange={(o) => !o && setReportItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Upload Lab Report</DialogTitle>
            <DialogDescription>{reportItem?.test_name}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUploadSubmit} className="space-y-3">
            <div>
              <Label className="text-xs">Clinical Summary *</Label>
              <Textarea required rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Key findings from the report..." className="mt-1 text-xs" />
            </div>
            <div>
              <Label className="text-xs">Extracted Parameters (test|value|unit|range|flag)</Label>
              <Textarea rows={3} value={paramLine} onChange={(e) => setParamLine(e.target.value)} className="mt-1 font-mono text-[11px]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setReportItem(null)}>Cancel</Button>
              <Button type="submit" disabled={uploadReportMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">
                Save Report & Generate AI Summary
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
