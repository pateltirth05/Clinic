import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { addDaysISO, formatCurrency, formatDateTime, WEEKDAYS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

export default function LandingPage() {
  const [specialty, setSpecialty] = useState("all");
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [selectedDate, setSelectedDate] = useState(addDaysISO(1));
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [form, setForm] = useState({ fullName: "", phone: "", email: "", age: "", gender: "Male", reason: "" });
  const [confirmation, setConfirmation] = useState(null);

  const { data: clinicData } = useQuery({
    queryKey: ["public-clinic"],
    queryFn: async () => (await api.get("/public/clinic")).data,
  });

  const { data: docsData, isLoading: docsLoading } = useQuery({
    queryKey: ["public-doctors", specialty],
    queryFn: async () =>
      (await api.get("/public/doctors", { params: specialty !== "all" ? { specialization: specialty } : {} })).data,
  });

  const { data: slotsData, isLoading: slotsLoading } = useQuery({
    queryKey: ["public-slots", selectedDoctor?.id, selectedDate],
    enabled: Boolean(selectedDoctor?.id && selectedDate),
    queryFn: async () =>
      (await api.get(`/public/doctors/${selectedDoctor.id}/slots`, { params: { date: selectedDate } })).data,
  });

  const bookMutation = useMutation({
    mutationFn: async (payload) => (await api.post("/public/appointments", payload)).data,
    onSuccess: (data) => {
      setConfirmation(data);
      toast.success("Appointment confirmed!");
    },
    onError: (err) => {
      toast.error(getErrorMessage(err, "Could not book this slot. Please try another time."));
    },
  });

  const doctors = docsData?.doctors || [];
  const clinic = clinicData?.clinic;
  const specialties = ["all", "General Physician", "Dermatologist", "Cardiologist"];

  const openBooking = (doc) => {
    setSelectedDoctor(doc);
    setSelectedDate(addDaysISO(1));
    setSelectedSlot(null);
    setConfirmation(null);
  };

  const handleBookSubmit = (e) => {
    e.preventDefault();
    if (!selectedSlot) return toast.error("Please select an available time slot");
    bookMutation.mutate({
      doctorId: selectedDoctor.id,
      startsAt: selectedSlot.startsAt,
      endsAt: selectedSlot.endsAt,
      fullName: form.fullName,
      phone: form.phone,
      email: form.email,
      age: form.age ? Number(form.age) : undefined,
      gender: form.gender,
      reason: form.reason,
    });
  };

  const workingDaysText = (schedules = []) => {
    const days = schedules.filter((s) => s.is_working).map((s) => WEEKDAYS[s.weekday]?.slice(0, 3));
    if (days.length === 0) return "By appointment";
    return days.length === 6 ? "Mon – Sat" : days.join(", ");
  };

  return (
    <div className="min-h-screen bg-[#f8fafb] text-slate-900">
      {/* Public Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <img
              src="https://bundals.com/assets/img/plush/ind-medical.webp?v=3"
              alt="Clinic Bundal logo"
              className="h-9 w-9 rounded-lg object-contain bg-white border border-slate-200 p-0.5"
            />
            <div>
              <div className="text-[15px] font-semibold tracking-tight text-slate-900">
                {clinic?.name || "Clinic Bundal"}
              </div>
              <div className="text-[11px] text-slate-500">Multi-Specialty Outpatient Care</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <a href="#doctors" className="hidden sm:inline text-sm font-medium text-slate-600 hover:text-slate-900">
              Find a Doctor
            </a>
            <Link to="/login">
              <Button variant="outline" size="sm" className="h-9 text-xs font-medium">
                Staff Portal Login
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20 items-center">
          <div className="lg:col-span-7">
            <Badge variant="outline" className="mb-4 border-teal-200 bg-teal-50 text-teal-800 font-medium px-3 py-1">
              <Sparkles className="mr-1.5 h-3 w-3" /> Instant Online Appointment Booking — No Account Required
            </Badge>
            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 leading-[1.12]">
              Connected clinic care, <br className="hidden sm:block" />
              from booking to recovery.
            </h1>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-slate-600">
              Book directly with our specialist physicians in under a minute. Receive an instant booking reference and
              real-time queue tracking link — seamlessly connected to reception, pharmacy, and diagnostics.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a href="#doctors">
                <Button size="lg" className="bg-teal-700 hover:bg-teal-800 text-white h-11 px-6">
                  <CalendarDays className="mr-2 h-4 w-4" />
                  Book an Appointment
                </Button>
              </a>
              <Link to="/login">
                <Button size="lg" variant="outline" className="h-11 px-6">
                  Open Clinic ERP
                </Button>
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-6 text-xs text-slate-500">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-teal-700" /> Verified Specialists
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-teal-700" /> Live Queue Tracking
              </div>
              <div className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-teal-700" /> {clinic?.city || "Ahmedabad"}, India
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">How it works</div>
              {[
                { step: "01", title: "Choose your doctor", desc: "Filter by specialty and check live available slots." },
                { step: "02", title: "Confirm without signup", desc: "Enter basic contact details and get a tracking link." },
                { step: "03", title: "Check in & track live", desc: "Receive your queue token at reception and monitor wait time." },
                { step: "04", title: "Connected pharmacy & lab", desc: "Prescriptions and lab orders flow directly to the care team." },
              ].map((s) => (
                <div key={s.step} className="flex gap-3.5 rounded-lg border border-slate-200/80 bg-white p-3.5">
                  <div className="text-xs font-bold text-teal-700 tabular-nums pt-0.5">{s.step}</div>
                  <div>
                    <div className="text-[13px] font-semibold text-slate-900">{s.title}</div>
                    <div className="text-[12px] text-slate-500">{s.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Doctor Discovery */}
      <section id="doctors" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Our Specialists</h2>
            <p className="mt-1 text-sm text-slate-500">
              Select a doctor to inspect real-time availability and reserve your slot.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {specialties.map((sp) => (
              <button
                key={sp}
                onClick={() => setSpecialty(sp)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors ${
                  specialty === sp
                    ? "bg-teal-700 text-white border-teal-700"
                    : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                }`}
              >
                {sp === "all" ? "All Specialties" : sp}
              </button>
            ))}
          </div>
        </div>

        {docsLoading ? (
          <div className="grid gap-5 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-3">
            {doctors.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 transition-all hover:border-teal-300 hover:shadow-sm"
              >
                <div className="flex items-start gap-3.5">
                  <img
                    src={doc.profile_image_url || "https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=200"}
                    alt={doc.full_name}
                    className="h-14 w-14 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold text-slate-900 truncate">{doc.full_name}</h3>
                    <div className="mt-0.5 text-xs font-medium text-teal-700">{doc.specialization}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{doc.qualification}</div>
                  </div>
                </div>

                <p className="mt-3.5 text-xs leading-relaxed text-slate-600 line-clamp-2 flex-1">{doc.bio}</p>

                <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs border border-slate-100">
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-slate-400 font-medium">Experience</div>
                    <div className="font-semibold text-slate-800">{doc.experience_years} Years</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-slate-400 font-medium">Consultation</div>
                    <div className="font-semibold text-slate-800 tabular-nums">{formatCurrency(doc.consultation_fee)}</div>
                  </div>
                  <div className="col-span-2 pt-1 border-t border-slate-200/70 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="flex items-center gap-1">
                      <CalendarDays className="h-3 w-3" /> {workingDaysText(doc.schedules)}
                    </span>
                    <span className={doc.is_available ? "text-emerald-700 font-medium" : "text-amber-700 font-medium"}>
                      {doc.is_available ? "Accepting Bookings" : "Limited"}
                    </span>
                  </div>
                </div>

                <Button
                  onClick={() => openBooking(doc)}
                  className="mt-4 w-full bg-slate-900 hover:bg-teal-700 text-white h-9 text-xs"
                >
                  <Stethoscope className="mr-1.5 h-3.5 w-3.5" />
                  Book Appointment
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-medium text-slate-700">
            <img
              src="https://bundals.com/assets/img/plush/ind-medical.webp?v=3"
              alt="Clinic Bundal logo"
              className="h-6 w-6 rounded object-contain bg-white border border-slate-200 p-0.5"
            />
            {clinic?.name || "Clinic Bundal"} — {clinic?.address || "SG Highway, Prahlad Nagar, Ahmedabad"}
          </div>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <Phone className="h-3 w-3" /> {clinic?.phone || "+91 80 4567 8900"}
            </span>
            <Link to="/login" className="text-teal-700 font-medium hover:underline">
              Staff Login
            </Link>
          </div>
        </div>
      </footer>

      {/* Booking Dialog */}
      <Dialog open={Boolean(selectedDoctor)} onOpenChange={(o) => !o && setSelectedDoctor(null)}>
        <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg">
              {confirmation ? "Appointment Confirmed" : `Book with ${selectedDoctor?.full_name}`}
            </DialogTitle>
            <DialogDescription>
              {confirmation
                ? "Save your booking reference and live tracking link below."
                : `${selectedDoctor?.specialization} · Consultation fee ${formatCurrency(selectedDoctor?.consultation_fee)}`}
            </DialogDescription>
          </DialogHeader>

          {confirmation ? (
            <div className="space-y-4 py-2">
              <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-emerald-900">Your slot is reserved</div>
                  <div className="text-xs text-emerald-800 mt-0.5">
                    Reference: <span className="font-mono font-semibold">{confirmation.bookingReference}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Patient</span>
                  <span className="font-semibold text-slate-900">{confirmation.appointment.patient_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Doctor</span>
                  <span className="font-semibold text-slate-900">{confirmation.appointment.doctor_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Scheduled Time</span>
                  <span className="font-semibold text-slate-900">{formatDateTime(confirmation.appointment.starts_at)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status</span>
                  <span className="font-semibold text-teal-700 uppercase">Booked</span>
                </div>
                <p className="pt-2 border-t border-slate-200 text-[11px] text-slate-500">
                  Note: Your physical queue token will be generated automatically when you check in at Clinic Bundal reception.
                </p>
              </div>

              <div className="flex gap-2">
                <Link to={confirmation.trackingUrl} className="flex-1">
                  <Button className="w-full bg-teal-700 hover:bg-teal-800 text-white">
                    Track Appointment Live <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Button variant="outline" onClick={() => setSelectedDoctor(null)}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleBookSubmit} className="space-y-4">
              {/* Date Selection */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Select Date</Label>
                  <Input
                    type="date"
                    min={addDaysISO(0)}
                    value={selectedDate}
                    onChange={(e) => {
                      setSelectedDate(e.target.value);
                      setSelectedSlot(null);
                    }}
                    className="mt-1 h-9 text-sm"
                  />
                </div>
                <div className="flex items-end gap-1.5">
                  <Button
                    type="button"
                    variant={selectedDate === addDaysISO(0) ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      setSelectedDate(addDaysISO(0));
                      setSelectedSlot(null);
                    }}
                    className="flex-1 h-9 text-xs"
                  >
                    Today
                  </Button>
                  <Button
                    type="button"
                    variant={selectedDate === addDaysISO(1) ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      setSelectedDate(addDaysISO(1));
                      setSelectedSlot(null);
                    }}
                    className="flex-1 h-9 text-xs"
                  >
                    Tomorrow
                  </Button>
                </div>
              </div>

              {/* Slot Picker */}
              <div>
                <Label className="text-xs">Available Slots</Label>
                {slotsLoading ? (
                  <div className="mt-2 h-20 animate-pulse rounded-md bg-slate-100" />
                ) : !slotsData?.isAvailable ? (
                  <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    {slotsData?.reason || "Doctor is not available on this date."}
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-40 overflow-y-auto p-1 border border-slate-100 rounded-md">
                    {(slotsData?.slots || []).map((slot) => {
                      const active = selectedSlot?.startsAt === slot.startsAt;
                      return (
                        <button
                          key={slot.startsAt}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => setSelectedSlot(slot)}
                          className={`rounded-md border px-2 py-1.5 text-[11px] font-medium tabular-nums transition-colors ${
                            !slot.available
                              ? "border-slate-100 bg-slate-50 text-slate-300 line-through cursor-not-allowed"
                              : active
                              ? "border-teal-700 bg-teal-700 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:border-teal-400"
                          }`}
                        >
                          {slot.startTime}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Patient Info */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div className="col-span-2 sm:col-span-1">
                  <Label className="text-xs">Full Name *</Label>
                  <Input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="e.g. Rohan Mehta"
                    className="mt-1 h-9 text-sm"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <Label className="text-xs">Mobile Number *</Label>
                  <Input
                    required
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    title="Enter a valid 10-digit mobile number"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                    placeholder="98XXXXXXXX"
                    className="mt-1 h-9 text-sm"
                  />
                </div>
                <div>
                  <Label className="text-xs">Age</Label>
                  <Input
                    type="number"
                    min="0"
                    max="120"
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    placeholder="32"
                    className="mt-1 h-9 text-sm"
                  />
                </div>
                <div>
                  <Label className="text-xs">Gender</Label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm"
                  >
                    <option>Male</option>
                    <option>Female</option>
                    <option>Other</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <Label className="text-xs">Reason for Visit (Optional)</Label>
                  <Textarea
                    rows={2}
                    value={form.reason}
                    onChange={(e) => setForm({ ...form, reason: e.target.value })}
                    placeholder="Brief symptoms or follow-up reason"
                    className="mt-1 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setSelectedDoctor(null)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={!selectedSlot || bookMutation.isPending}
                  className="bg-teal-700 hover:bg-teal-800 text-white"
                >
                  {bookMutation.isPending ? "Booking..." : "Confirm Appointment"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
