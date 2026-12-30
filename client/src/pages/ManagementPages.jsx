import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { formatDateTime, ROLE_LABELS, todayISO } from "@/lib/format";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

export function EmployeesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    role: "receptionist",
    password: "BundalDemo@123",
    specialization: "General Physician",
    consultation_fee: 600,
  });

  const { data: staffData } = useQuery({
    queryKey: ["staff"],
    queryFn: async () => (await api.get("/management/staff")).data,
  });
  const { data: attData } = useQuery({
    queryKey: ["attendance"],
    queryFn: async () => (await api.get("/management/attendance", { params: { date: todayISO() } })).data,
  });

  const addStaff = useMutation({
    mutationFn: (payload) => api.post("/management/staff", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      queryClient.invalidateQueries({ queryKey: ["doctors"] });
      setAddOpen(false);
      setForm({ full_name: "", email: "", phone: "", role: "receptionist", password: "BundalDemo@123", specialization: "General Physician", consultation_fee: 600 });
      toast.success("Staff member added successfully");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const markAtt = useMutation({
    mutationFn: ({ staff_id, status }) => api.post("/management/attendance", { staff_id, status, attendance_date: todayISO() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
      toast.success("Attendance updated");
    },
  });

  const staff = staffData?.staff || [];
  const attendance = attData?.attendance || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employees & Attendance"
        description="Staff directory, role assignments, and daily attendance tracking"
        actions={
          user?.role === "admin" && (
            <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white h-9 text-xs" onClick={() => setAddOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Staff Member
            </Button>
          )
        }
      />
      <Tabs defaultValue="directory">
        <TabsList>
          <TabsTrigger value="directory" className="text-xs">Directory ({staff.length})</TabsTrigger>
          <TabsTrigger value="attendance" className="text-xs">Today's Attendance</TabsTrigger>
        </TabsList>
        <TabsContent value="directory" className="mt-4">
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Last Login</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{s.full_name}</td>
                    <td className="px-4 py-3">{ROLE_LABELS[s.role] || s.role}</td>
                    <td className="px-4 py-3 text-slate-600">{s.email}</td>
                    <td className="px-4 py-3 text-slate-600 tabular-nums">{s.phone}</td>
                    <td className="px-4 py-3 text-slate-400">{s.last_login_at ? formatDateTime(s.last_login_at) : "Never"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
        <TabsContent value="attendance" className="mt-4">
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.map((a) => (
                  <tr key={a.staff_id}>
                    <td className="px-4 py-2.5 font-semibold">{a.full_name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{ROLE_LABELS[a.role] || a.role}</td>
                    <td className="px-4 py-2.5"><StatusPill status={a.status} /></td>
                    <td className="px-4 py-2.5 text-right space-x-1">
                      {["present", "half_day", "absent", "leave"].map((st) => (
                        <Button key={st} size="sm" variant="outline" className="h-6 px-2 text-[10px] capitalize" onClick={() => markAtt.mutate({ staff_id: a.staff_id, status: st })}>
                          {st.replace("_", " ")}
                        </Button>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Add Staff Member</DialogTitle></DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); addStaff.mutate(form); }} className="space-y-3">
            <div><Label className="text-xs">Full Name *</Label><Input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Role *</Label>
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs">
                  <option value="receptionist">Receptionist</option>
                  <option value="pharmacist">Pharmacist</option>
                  <option value="doctor">Doctor</option>
                  <option value="lab_technician">Lab Technician</option>
                  <option value="accountant">Accountant</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
              <div><Label className="text-xs">Mobile *</Label><Input required type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="Enter a valid 10-digit mobile number" placeholder="98XXXXXXXX" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} className="mt-1 h-9 text-xs" /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label className="text-xs">Email (Login ID) *</Label><Input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 h-9 text-xs" /></div>
              <div><Label className="text-xs">Password *</Label><Input required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            </div>
            {form.role === "doctor" && (
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="text-xs">Specialization</Label><Input value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })} className="mt-1 h-9 text-xs" /></div>
                <div><Label className="text-xs">Fee (₹)</Label><Input type="number" value={form.consultation_fee} onChange={(e) => setForm({ ...form, consultation_fee: e.target.value })} className="mt-1 h-9 text-xs" /></div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={addStaff.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">Create Staff Account</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AuditLogsPage() {
  const { data } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: async () => (await api.get("/management/audit-logs")).data,
  });
  const logs = data?.logs || [];

  return (
    <div className="space-y-5">
      <PageHeader title="Audit Logs" description="Immutable chronological record of sensitive clinic actions and workflow transitions" />
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{formatDateTime(l.created_at)}</td>
                <td className="px-4 py-2.5">
                  <div className="font-medium text-slate-900">{l.actor_name || "System"}</div>
                  <div className="text-[10px] text-slate-400">{ROLE_LABELS[l.actor_role] || l.actor_role}</div>
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-teal-800">{l.action}</td>
                <td className="px-4 py-2.5 text-slate-600">{l.entity_type}</td>
                <td className="px-4 py-2.5 text-slate-500">{l.reason || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["clinic-settings"],
    queryFn: async () => (await api.get("/management/settings")).data,
  });
  const [form, setForm] = useState({ name: "", email: "", phone: "", address: "", city: "", state: "" });

  useEffect(() => {
    if (data?.clinic) {
      setForm({
        name: data.clinic.name || "",
        email: data.clinic.email || "",
        phone: data.clinic.phone || "",
        address: data.clinic.address || "",
        city: data.clinic.city || "",
        state: data.clinic.state || "",
      });
    }
  }, [data?.clinic]);

  const saveMutation = useMutation({
    mutationFn: (payload) => api.patch("/management/settings", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["clinic-settings"] });
      toast.success("Clinic settings updated");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  return (
    <div className="space-y-5 max-w-2xl">
      <PageHeader title="Clinic Settings" description="Manage Clinic Bundal profile and contact information" />
      <SectionCard title="Clinic Profile">
        <form onSubmit={(e) => { e.preventDefault(); saveMutation.mutate(form); }} className="p-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div><Label className="text-xs">Clinic Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div><Label className="text-xs">Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div><Label className="text-xs">Email</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div><Label className="text-xs">City</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="mt-1 h-9 text-xs" /></div>
            <div className="sm:col-span-2"><Label className="text-xs">Address</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="mt-1 h-9 text-xs" /></div>
          </div>
          <Button type="submit" disabled={saveMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white text-xs h-9">Save Changes</Button>
        </form>
      </SectionCard>
    </div>
  );
}
