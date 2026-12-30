import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarOff, Clock, Plus, Stethoscope } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency, WEEKDAYS } from "@/lib/format";
import { PageHeader } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

export default function DoctorsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [leaveDoc, setLeaveDoc] = useState(null);
  const [leaveForm, setLeaveForm] = useState({ exception_date: "", exception_type: "leave", reason: "" });
  const [addOpen, setAddOpen] = useState(false);
  const [docForm, setDocForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    password: "BundalDemo@123",
    specialization: "General Physician",
    consultation_fee: 600,
  });

  const { data, isLoading } = useQuery({
    queryKey: ["doctors"],
    queryFn: async () => (await api.get("/doctors")).data,
  });

  const availMutation = useMutation({
    mutationFn: ({ id, is_available }) => api.patch(`/doctors/${id}/availability`, { is_available }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Doctor availability updated");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const leaveMutation = useMutation({
    mutationFn: ({ id, payload }) => api.post(`/doctors/${id}/exceptions`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors"] });
      setLeaveDoc(null);
      setLeaveForm({ exception_date: "", exception_type: "leave", reason: "" });
      toast.success("Schedule exception recorded");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const addDocMutation = useMutation({
    mutationFn: (payload) =>
      api.post("/management/staff", {
        ...payload,
        role: "doctor",
        consultation_fee: Number(payload.consultation_fee) || 500,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctors"] });
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      setAddOpen(false);
      setDocForm({ full_name: "", email: "", phone: "", password: "BundalDemo@123", specialization: "General Physician", consultation_fee: 600 });
      toast.success("Doctor added with default Mon–Sat schedule! Now bookable online & at reception.");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const doctors = data?.doctors || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Doctors & Schedules"
        description="Manage independent working hours, consultation fees, availability, and leave exceptions"
        actions={
          user?.role === "admin" && (
            <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white h-9 text-xs" onClick={() => setAddOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Add New Doctor
            </Button>
          )
        }
      />

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-80 animate-pulse rounded-lg border bg-white" />)}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {doctors.map((doc) => {
            const canEdit = user?.role === "admin" || user?.role === "receptionist" || user?.id === doc.id;
            return (
              <div key={doc.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                <div className="p-5 border-b border-slate-100 flex items-start gap-3.5">
                  <img
                    src={doc.profile_image_url || "https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=200"}
                    alt={doc.full_name}
                    className="h-14 w-14 rounded-lg object-cover border border-slate-200"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-[15px] font-semibold text-slate-900 truncate">{doc.full_name}</h3>
                      <Badge
                        variant="outline"
                        className={
                          doc.is_available
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]"
                            : "border-amber-200 bg-amber-50 text-amber-700 text-[10px]"
                        }
                      >
                        {doc.is_available ? "Active" : "Away / Delayed"}
                      </Badge>
                    </div>
                    <div className="text-xs font-medium text-teal-700">{doc.specialization}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{doc.qualification}</div>
                  </div>
                </div>

                <div className="p-5 space-y-4 flex-1 text-xs">
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 border border-slate-100">
                    <div>
                      <div className="text-[10px] text-slate-400">Consult Fee</div>
                      <div className="font-semibold tabular-nums">{formatCurrency(doc.consultation_fee)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Follow-up</div>
                      <div className="font-semibold tabular-nums">{formatCurrency(doc.followup_fee)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Exp.</div>
                      <div className="font-semibold">{doc.experience_years} yrs</div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">
                      <Clock className="h-3 w-3" /> Weekly Duty Schedule
                    </div>
                    <div className="space-y-1">
                      {(doc.schedules || []).map((s) => (
                        <div key={s.weekday} className="flex items-center justify-between text-[11px] py-0.5 border-b border-slate-50 last:border-0">
                          <span className="font-medium text-slate-700">{WEEKDAYS[s.weekday]}</span>
                          {s.is_working ? (
                            <span className="tabular-nums text-slate-600">
                              {String(s.start_time).slice(0, 5)} – {String(s.end_time).slice(0, 5)} ({s.slot_duration_minutes}m)
                            </span>
                          ) : (
                            <span className="text-slate-400">Off Duty</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {(doc.exceptions || []).length > 0 && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5 space-y-1">
                      <div className="text-[10px] font-semibold uppercase text-amber-800">Upcoming Exceptions</div>
                      {doc.exceptions.map((ex) => (
                        <div key={ex.id} className="text-[11px] text-amber-900">
                          {String(ex.exception_date).slice(0, 10)} — {ex.exception_type} {ex.reason ? `(${ex.reason})` : ""}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canEdit && (
                  <div className="border-t border-slate-100 p-3 bg-slate-50/50 flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1 h-8 text-xs"
                      onClick={() => availMutation.mutate({ id: doc.id, is_available: !doc.is_available })}
                    >
                      <Stethoscope className="mr-1 h-3.5 w-3.5" />
                      {doc.is_available ? "Mark Delayed / Away" : "Mark Available"}
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setLeaveDoc(doc)}>
                      <CalendarOff className="mr-1 h-3.5 w-3.5" /> Leave
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add New Doctor Dialog (Admin only) */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Doctor</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); addDocMutation.mutate(docForm); }} className="space-y-3">
            <div>
              <Label className="text-xs">Full Name *</Label>
              <Input required placeholder="e.g. Dr. Kavya Verma" value={docForm.full_name} onChange={(e) => setDocForm({ ...docForm, full_name: e.target.value })} className="mt-1 h-9 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Email (Login ID) *</Label>
                <Input required type="email" placeholder="doctor4@gmail.com" value={docForm.email} onChange={(e) => setDocForm({ ...docForm, email: e.target.value })} className="mt-1 h-9 text-xs" />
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
                  value={docForm.phone}
                  onChange={(e) => setDocForm({ ...docForm, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                  className="mt-1 h-9 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">Specialization *</Label>
                <Input required placeholder="Pediatrician" value={docForm.specialization} onChange={(e) => setDocForm({ ...docForm, specialization: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div>
                <Label className="text-xs">Consultation Fee (₹) *</Label>
                <Input required type="number" min="0" value={docForm.consultation_fee} onChange={(e) => setDocForm({ ...docForm, consultation_fee: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
              <div className="col-span-2">
                <Label className="text-xs">Login Password *</Label>
                <Input required type="text" value={docForm.password} onChange={(e) => setDocForm({ ...docForm, password: e.target.value })} className="mt-1 h-9 text-xs" />
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              A default Mon–Sat (09:00–17:00, 15m slots) schedule is automatically assigned so the doctor can accept bookings immediately.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={addDocMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">
                {addDocMutation.isPending ? "Creating..." : "Create Doctor"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(leaveDoc)} onOpenChange={(o) => !o && setLeaveDoc(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Record Leave / Exception</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              leaveMutation.mutate({ id: leaveDoc.id, payload: leaveForm });
            }}
            className="space-y-3"
          >
            <div className="text-xs text-slate-500">Doctor: <span className="font-semibold text-slate-800">{leaveDoc?.full_name}</span></div>
            <div>
              <Label className="text-xs">Date *</Label>
              <Input type="date" required value={leaveForm.exception_date} onChange={(e) => setLeaveForm({ ...leaveForm, exception_date: e.target.value })} className="mt-1 h-9 text-xs" />
            </div>
            <div>
              <Label className="text-xs">Type</Label>
              <select value={leaveForm.exception_type} onChange={(e) => setLeaveForm({ ...leaveForm, exception_type: e.target.value })} className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2.5 text-xs">
                <option value="leave">Full-Day Leave</option>
                <option value="unavailable">Unavailable</option>
              </select>
            </div>
            <div>
              <Label className="text-xs">Reason</Label>
              <Input value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} placeholder="Conference / personal leave" className="mt-1 h-9 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setLeaveDoc(null)}>Cancel</Button>
              <Button type="submit" className="bg-teal-700 hover:bg-teal-800 text-white">Save Exception</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
