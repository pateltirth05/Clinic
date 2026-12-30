import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CheckCircle2, Plus, Search, Ticket, XCircle } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { addDaysISO, formatDateTime, formatTime, todayISO } from "@/lib/format";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

export default function AppointmentsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isDoctor = user?.role === "doctor";

  const [dateFilter, setDateFilter] = useState("today"); // today, tomorrow, all, custom
  const [customDate, setCustomDate] = useState(todayISO());
  const [doctorId, setDoctorId] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [bookingOpen, setBookingOpen] = useState(false);

  const [newAppt, setNewAppt] = useState({
    doctorId: "",
    date: todayISO(),
    selectedSlot: null,
    full_name: "",
    phone: "",
    gender: "Male",
    reason: "",
    checkInImmediately: false,
  });

  const activeDate =
    dateFilter === "today" ? todayISO() : dateFilter === "tomorrow" ? addDaysISO(1) : dateFilter === "custom" ? customDate : undefined;

  const { data: docsData } = useQuery({
    queryKey: ["doctors"],
    queryFn: async () => (await api.get("/doctors")).data,
  });
  const doctors = docsData?.doctors || [];

  const { data: apptsData, isLoading } = useQuery({
    queryKey: ["appointments", activeDate, doctorId, statusFilter, search],
    queryFn: async () =>
      (
        await api.get("/appointments", {
          params: {
            date: activeDate,
            doctorId: doctorId !== "all" ? doctorId : undefined,
            status: statusFilter !== "all" ? statusFilter : undefined,
            search: search || undefined,
          },
        })
      ).data,
  });

  const { data: slotsData } = useQuery({
    queryKey: ["staff-slots", newAppt.doctorId, newAppt.date],
    enabled: Boolean(bookingOpen && newAppt.doctorId && newAppt.date),
    queryFn: async () => (await api.get(`/doctors/${newAppt.doctorId}/slots`, { params: { date: newAppt.date } })).data,
  });

  const checkInMutation = useMutation({
    mutationFn: (id) => api.post(`/appointments/${id}/check-in`),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["queue"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(`Checked in! Token generated: ${res.data.queueEntry.token_label}`);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const cancelMutation = useMutation({
    mutationFn: (id) => api.patch(`/appointments/${id}`, { status: "cancelled", cancellationReason: "Cancelled by staff" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      toast.success("Appointment cancelled");
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const createMutation = useMutation({
    mutationFn: (payload) => api.post("/appointments", payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["queue"] });
      setBookingOpen(false);
      toast.success(
        res.data.queueEntry
          ? `Walk-in booked & checked in (${res.data.queueEntry.token_label})`
          : "Appointment booked successfully"
      );
      setNewAppt({ doctorId: "", date: todayISO(), selectedSlot: null, full_name: "", phone: "", gender: "Male", reason: "", checkInImmediately: false });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const appointments = apptsData?.appointments || [];

  const handleCreate = (e) => {
    e.preventDefault();
    if (!newAppt.selectedSlot) return toast.error("Please select a slot");
    createMutation.mutate({
      doctorId: newAppt.doctorId,
      startsAt: newAppt.selectedSlot.startsAt,
      endsAt: newAppt.selectedSlot.endsAt,
      appointmentType: "walk_in",
      reason: newAppt.reason,
      checkInImmediately: newAppt.checkInImmediately,
      patient: {
        full_name: newAppt.full_name,
        phone: newAppt.phone,
        gender: newAppt.gender,
      },
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Appointments"
        description={
          isDoctor
            ? "Your upcoming and completed appointments for the day"
            : "Central multi-doctor appointment scheduling and patient check-in"
        }
        actions={
          !isDoctor && (
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white h-9 text-xs"
              onClick={() => {
                setNewAppt((prev) => ({ ...prev, doctorId: doctors[0]?.id || "" }));
                setBookingOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> New / Walk-in Appointment
            </Button>
          )
        }
      />

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex items-center rounded-md border border-slate-200 p-0.5 bg-slate-50">
          {[
            { id: "today", label: "Today" },
            { id: "tomorrow", label: "Tomorrow" },
            { id: "all", label: "All Dates" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setDateFilter(tab.id)}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                dateFilter === tab.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Input
          type="date"
          value={customDate}
          onChange={(e) => {
            setCustomDate(e.target.value);
            setDateFilter("custom");
          }}
          className="h-8 w-36 text-xs"
        />

        {!isDoctor && (
          <select
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
          >
            <option value="all">All Doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.full_name} ({d.specialization})
              </option>
            ))}
          </select>
        )}

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs"
        >
          <option value="all">All Statuses</option>
          <option value="booked">Booked</option>
          <option value="confirmed">Confirmed</option>
          <option value="checked_in">Checked In</option>
          <option value="in_consultation">In Consultation</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <div className="relative ml-auto min-w-[200px] flex-1 sm:flex-initial">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <Input
            placeholder="Search patient or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      {/* Appointments Table */}
      {isLoading ? (
        <div className="h-64 animate-pulse rounded-lg border bg-white" />
      ) : appointments.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No appointments found"
          description="Try changing the date or doctor filter, or book a walk-in appointment."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Doctor</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Token</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-900 tabular-nums">{formatTime(a.starts_at)}</div>
                    <div className="text-[11px] text-slate-400">{formatDateTime(a.starts_at).split(",")[0]}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{a.patient_name}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">{a.patient_phone}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">{a.doctor_name}</div>
                    <div className="text-[11px] text-teal-700">{a.specialization}</div>
                  </td>
                  <td className="px-4 py-3 capitalize text-slate-600">{a.appointment_type.replace("_", "-")}</td>
                  <td className="px-4 py-3">
                    {a.token_label ? (
                      <span className="inline-flex items-center gap-1 rounded bg-teal-50 border border-teal-200 px-2 py-0.5 font-mono font-semibold text-teal-800">
                        <Ticket className="h-3 w-3" /> {a.token_label}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={a.status} />
                  </td>
                  <td className="px-4 py-3 max-w-[200px] truncate text-slate-600">{a.reason || "—"}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                    {!isDoctor && ["booked", "confirmed"].includes(a.status) && (
                      <>
                        <Button
                          size="sm"
                          className="h-7 px-2.5 text-[11px] bg-teal-700 hover:bg-teal-800 text-white"
                          onClick={() => checkInMutation.mutate(a.id)}
                          disabled={checkInMutation.isPending}
                        >
                          <CheckCircle2 className="mr-1 h-3 w-3" /> Check In
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-[11px] text-rose-600 hover:text-rose-700"
                          onClick={() => cancelMutation.mutate(a.id)}
                        >
                          <XCircle className="h-3 w-3" />
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New / Walk-in Booking Modal */}
      <Dialog open={bookingOpen} onOpenChange={setBookingOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Appointment / Walk-In</DialogTitle>
            <DialogDescription>Choose a doctor and available slot to prevent double bookings.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Doctor</Label>
                <select
                  required
                  value={newAppt.doctorId}
                  onChange={(e) => setNewAppt({ ...newAppt, doctorId: e.target.value, selectedSlot: null })}
                  className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>{d.full_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs">Date</Label>
                <Input
                  type="date"
                  value={newAppt.date}
                  onChange={(e) => setNewAppt({ ...newAppt, date: e.target.value, selectedSlot: null })}
                  className="mt-1 h-9 text-xs"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Select Available Slot</Label>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto border rounded-md p-2">
                {(slotsData?.slots || []).map((slot) => (
                  <button
                    key={slot.startsAt}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => setNewAppt({ ...newAppt, selectedSlot: slot })}
                    className={`rounded border px-2 py-1 text-[11px] font-medium tabular-nums ${
                      !slot.available
                        ? "bg-slate-50 text-slate-300 line-through cursor-not-allowed"
                        : newAppt.selectedSlot?.startsAt === slot.startsAt
                        ? "bg-teal-700 text-white border-teal-700"
                        : "bg-white text-slate-700 hover:border-teal-400"
                    }`}
                  >
                    {slot.startTime}
                  </button>
                ))}
                {(slotsData?.slots || []).length === 0 && (
                  <div className="col-span-4 py-3 text-center text-xs text-slate-400">
                    {slotsData?.reason || "No slots available for this day."}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Patient Name *</Label>
                <Input required value={newAppt.full_name} onChange={(e) => setNewAppt({ ...newAppt, full_name: e.target.value })} className="mt-1 h-9 text-xs" />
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
                  value={newAppt.phone}
                  onChange={(e) => setNewAppt({ ...newAppt, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                  className="mt-1 h-9 text-xs"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Reason for Visit</Label>
              <Input value={newAppt.reason} onChange={(e) => setNewAppt({ ...newAppt, reason: e.target.value })} className="mt-1 h-9 text-xs" />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={newAppt.checkInImmediately}
                onChange={(e) => setNewAppt({ ...newAppt, checkInImmediately: e.target.checked })}
                className="rounded border-slate-300"
              />
              Check in immediately and generate queue token
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setBookingOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending} className="bg-teal-700 hover:bg-teal-800 text-white">
                {createMutation.isPending ? "Saving..." : "Book Appointment"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
