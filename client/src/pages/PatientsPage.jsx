import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Plus, Search, Users } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { calcAge, formatCurrency, formatDateTime } from "@/lib/format";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";

export default function PatientsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [genderFilter, setGenderFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [addOpen, setAddOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    date_of_birth: "",
    gender: "Male",
    blood_group: "",
    allergies: "",
    medical_history: "",
  });

  const { data, isLoading } = useQuery({
    queryKey: ["patients", search],
    queryFn: async () => (await api.get("/patients", { params: search ? { search } : {} })).data,
  });

  const { data: detailData, isLoading: detailLoading } = useQuery({
    queryKey: ["patient-detail", selectedId],
    enabled: Boolean(selectedId),
    queryFn: async () => (await api.get(`/patients/${selectedId}`)).data,
  });

  const createMutation = useMutation({
    mutationFn: (payload) => api.post("/patients", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      setAddOpen(false);
      setForm({ full_name: "", phone: "", email: "", date_of_birth: "", gender: "Male", blood_group: "", allergies: "", medical_history: "" });
      toast.success("Patient registered");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const patients = useMemo(() => {
    let list = (data?.patients || []).filter((p) => {
      if (genderFilter !== "all" && (p.gender || "").toLowerCase() !== genderFilter.toLowerCase()) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === "name") return (a.full_name || "").localeCompare(b.full_name || "");
      if (sortBy === "visits") return Number(b.visit_count || 0) - Number(a.visit_count || 0);
      return new Date(b.created_at) - new Date(a.created_at);
    });
  }, [data?.patients, genderFilter, sortBy]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Patients"
        description="Unified patient registry shared across reception, doctors, pharmacy, laboratory, and billing"
        actions={
          <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white h-9 text-xs" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Register Patient
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <div className="relative min-w-[200px] flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <Input
            placeholder="Search by patient name or mobile number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>
        <select value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs">
          <option value="all">All Genders</option>
          <option value="Male">Male</option>
          <option value="Female">Female</option>
          <option value="Other">Other</option>
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs">
          <option value="newest">Sort: Newest</option>
          <option value="name">Sort: Name A–Z</option>
          <option value="visits">Sort: Most Visits</option>
        </select>
        <span className="ml-auto text-xs text-slate-500 tabular-nums">{patients.length} patients</span>
      </div>

      {isLoading ? (
        <div className="h-64 animate-pulse rounded-lg border bg-white" />
      ) : patients.length === 0 ? (
        <EmptyState icon={Users} title="No patients found" description="Try another search or register a new patient." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Age / Gender</th>
                <th className="px-4 py-3">Blood Group</th>
                <th className="px-4 py-3">Allergies</th>
                <th className="px-4 py-3">Visits</th>
                <th className="px-4 py-3 text-right">Record</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {patients.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70 cursor-pointer" onClick={() => setSelectedId(p.id)}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{p.full_name}</td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">{p.phone}</td>
                  <td className="px-4 py-3 text-slate-600">{calcAge(p.date_of_birth)} · {p.gender || "—"}</td>
                  <td className="px-4 py-3 font-medium text-slate-700">{p.blood_group || "—"}</td>
                  <td className="px-4 py-3">
                    {p.allergies && p.allergies !== "None" ? (
                      <span className="inline-flex items-center gap-1 rounded bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                        <AlertCircle className="h-3 w-3" /> {p.allergies}
                      </span>
                    ) : (
                      <span className="text-slate-400">None</span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums font-medium text-slate-700">{p.visit_count || 0}</td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="outline" className="h-7 text-[11px]">Open</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Register Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Register New Patient</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form); }} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label className="text-xs">Full Name *</Label>
                <Input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Mobile Number *</Label>
                <Input
                  required
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[0-9]{10}"
                  title="Enter a valid 10-digit mobile number"
                  placeholder="98XXXXXXXX"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                  className="mt-1 h-9 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">Date of Birth</Label>
                <Input type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Gender</Label>
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2.5 text-xs">
                  <option>Male</option><option>Female</option><option>Other</option>
                </select>
              </div>
              <div>
                <Label className="text-xs">Blood Group</Label>
                <Input value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })} placeholder="O+" className="mt-1 h-9 text-xs" />
              </div>
              <div className="col-span-2">
                <Label className="text-xs">Allergies</Label>
                <Input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} placeholder="e.g. Penicillin" className="mt-1 h-9 text-xs" />
              </div>
              <div className="col-span-2">
                <Label className="text-xs">Medical History</Label>
                <Input value={form.medical_history} onChange={(e) => setForm({ ...form, medical_history: e.target.value })} placeholder="e.g. Hypertension, Diabetes" className="mt-1 h-9 text-xs" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">Save Patient</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Patient Record Sheet */}
      <Sheet open={Boolean(selectedId)} onOpenChange={(o) => !o && setSelectedId(null)}>
        <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{detailData?.patient?.full_name || "Patient Record"}</SheetTitle>
          </SheetHeader>
          {detailLoading || !detailData ? (
            <div className="mt-6 h-40 animate-pulse rounded bg-slate-100" />
          ) : (
            <div className="mt-4 space-y-4 text-xs">
              <div className="rounded-lg border bg-slate-50 p-3.5 grid grid-cols-2 gap-2">
                <div><span className="text-slate-400">Phone:</span> <span className="font-medium">{detailData.patient.phone}</span></div>
                <div><span className="text-slate-400">Blood:</span> <span className="font-medium">{detailData.patient.blood_group || "—"}</span></div>
                <div><span className="text-slate-400">Allergies:</span> <span className="font-medium text-rose-700">{detailData.patient.allergies || "None"}</span></div>
                <div><span className="text-slate-400">History:</span> <span className="font-medium">{detailData.patient.medical_history || "None"}</span></div>
              </div>

              <Tabs defaultValue="consults">
                <TabsList className="grid grid-cols-4 w-full">
                  <TabsTrigger value="consults" className="text-[11px]">Visits ({detailData.consultations.length})</TabsTrigger>
                  <TabsTrigger value="rx" className="text-[11px]">Rx ({detailData.prescriptions.length})</TabsTrigger>
                  <TabsTrigger value="labs" className="text-[11px]">Labs ({detailData.labOrders.length})</TabsTrigger>
                  <TabsTrigger value="bills" className="text-[11px]">Bills ({detailData.invoices.length})</TabsTrigger>
                </TabsList>

                <TabsContent value="consults" className="space-y-2 mt-3">
                  {detailData.consultations.map((c) => (
                    <div key={c.id} className="rounded-lg border p-3">
                      <div className="flex justify-between">
                        <span className="font-semibold text-slate-900">{c.diagnosis || c.chief_complaint || "Consultation"}</span>
                        <span className="text-[10px] text-slate-400">{formatDateTime(c.created_at)}</span>
                      </div>
                      <div className="mt-1 text-slate-500">{c.doctor_name} · {c.treatment_plan}</div>
                    </div>
                  ))}
                  {detailData.consultations.length === 0 && <div className="py-6 text-center text-slate-400">No consultations yet.</div>}
                </TabsContent>

                <TabsContent value="rx" className="space-y-2 mt-3">
                  {detailData.prescriptions.map((r) => (
                    <div key={r.id} className="rounded-lg border p-3">
                      <div className="flex justify-between mb-1.5">
                        <span className="font-semibold">{r.doctor_name}</span>
                        <StatusPill status={r.status} />
                      </div>
                      {(r.items || []).map((it) => (
                        <div key={it.id} className="text-slate-600">
                          • {it.medicine_name} {it.strength} — {it.morning}-{it.afternoon}-{it.night} ({it.duration_days}d)
                        </div>
                      ))}
                    </div>
                  ))}
                </TabsContent>

                <TabsContent value="labs" className="space-y-2 mt-3">
                  {detailData.labOrders.map((lo) => (
                    <div key={lo.id} className="rounded-lg border p-3 space-y-1.5">
                      <div className="flex justify-between">
                        <span className="font-semibold">{lo.doctor_name}</span>
                        <StatusPill status={lo.status} />
                      </div>
                      {(lo.items || []).map((it, idx) => (
                        <div key={idx} className="rounded bg-slate-50 p-2">
                          <div className="font-medium">{it.test_name}</div>
                          {it.report_summary && <div className="text-slate-600 mt-0.5">{it.report_summary}</div>}
                          {it.ai_explanation && <div className="text-teal-700 mt-1 text-[11px]">{it.ai_explanation}</div>}
                        </div>
                      ))}
                    </div>
                  ))}
                </TabsContent>

                <TabsContent value="bills" className="space-y-2 mt-3">
                  {detailData.invoices.map((inv) => (
                    <div key={inv.id} className="rounded-lg border p-3 flex items-center justify-between">
                      <div>
                        <div className="font-mono font-semibold">{inv.invoice_number}</div>
                        <div className="text-[11px] text-slate-500 capitalize">{inv.invoice_type} · Paid {formatCurrency(inv.paid_amount)}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-semibold tabular-nums">{formatCurrency(inv.total_amount)}</div>
                        <StatusPill status={inv.status} />
                      </div>
                    </div>
                  ))}
                </TabsContent>
              </Tabs>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
