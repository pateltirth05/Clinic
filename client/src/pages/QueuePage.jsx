import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, Pause, Play, RotateCcw, SkipForward, Stethoscope, Ticket, UserCheck } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { todayISO } from "@/lib/format";
import { PageHeader, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const COLUMNS = [
  { id: "waiting", label: "Waiting", accent: "border-t-amber-500" },
  { id: "called", label: "Called", accent: "border-t-sky-500" },
  { id: "on_hold", label: "On Hold", accent: "border-t-orange-500" },
  { id: "skipped", label: "Skipped", accent: "border-t-rose-500" },
  { id: "in_consultation", label: "In Consultation", accent: "border-t-teal-600" },
  { id: "completed", label: "Completed", accent: "border-t-emerald-500" },
];

export default function QueuePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isDoctor = user?.role === "doctor";
  const [doctorId, setDoctorId] = useState("all");

  const { data: docsData } = useQuery({
    queryKey: ["doctors"],
    queryFn: async () => (await api.get("/doctors")).data,
  });
  const doctors = docsData?.doctors || [];

  const { data, isLoading } = useQuery({
    queryKey: ["queue", doctorId],
    queryFn: async () =>
      (await api.get("/queue", { params: { date: todayISO(), doctorId: doctorId !== "all" ? doctorId : undefined } })).data,
    refetchInterval: 15000,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/queue/${id}/status`, { status }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["queue"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(`Queue status updated to ${vars.status.replace("_", " ")}`);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const startConsultMutation = useMutation({
    mutationFn: (appointmentId) => api.post("/consultations/start", { appointmentId }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["queue"] });
      navigate(`/app/consultations?id=${res.data.consultation.id}`);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const entries = data?.entries || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Live Reception Queue"
        description={
          isDoctor
            ? "Track your checked-in patients and call the next visit"
            : "Manage patient flow, call tokens, and coordinate consultations across all doctors"
        }
        actions={
          !isDoctor && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setDoctorId("all")}
                className={`rounded-full px-3 py-1 text-xs font-medium border ${
                  doctorId === "all" ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200"
                }`}
              >
                All Doctors
              </button>
              {doctors.map((d) => (
                <button
                  key={d.id}
                  onClick={() => setDoctorId(d.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium border ${
                    doctorId === d.id ? "bg-teal-700 text-white border-teal-700" : "bg-white text-slate-600 border-slate-200"
                  }`}
                >
                  {d.full_name}
                </button>
              ))}
            </div>
          )
        }
      />

      {isLoading ? (
        <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
          {COLUMNS.map((c) => (
            <div key={c.id} className="h-80 animate-pulse rounded-lg border bg-white" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 min-w-[280px]">
          {COLUMNS.map((col) => {
            const colEntries = entries.filter((e) => e.status === col.id);
            return (
              <div key={col.id} className={`flex flex-col rounded-lg border border-slate-200 border-t-3 ${col.accent} bg-slate-50/70 min-h-[420px]`}>
                <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-3 py-2.5">
                  <span className="text-xs font-semibold text-slate-800">{col.label}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 tabular-nums">
                    {colEntries.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2.5 p-2.5">
                  {colEntries.map((e) => (
                    <div key={e.id} className="rounded-lg border border-slate-200 bg-white p-3 shadow-2xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 rounded bg-teal-50 border border-teal-200 px-1.5 py-0.5 font-mono text-[11px] font-bold text-teal-800">
                          <Ticket className="h-3 w-3" /> {e.token_label}
                        </span>
                        {e.priority !== "normal" && <StatusPill status={e.priority} className="text-[10px]" />}
                      </div>

                      <div>
                        <div className="text-[13px] font-semibold text-slate-900 leading-tight">{e.patient_name}</div>
                        <div className="mt-0.5 text-[11px] text-slate-500 truncate">{e.doctor_name}</div>
                      </div>

                      <div className="flex items-center gap-1 text-[10px] text-slate-400">
                        <Clock className="h-3 w-3" />
                        Waiting {e.wait_minutes}m
                      </div>

                      {/* Contextual Queue Actions */}
                      <div className="flex flex-wrap gap-1 pt-1.5 border-t border-slate-100">
                        {col.id === "waiting" && (
                          <>
                            <Button size="sm" className="h-6 px-2 text-[10px] bg-sky-600 hover:bg-sky-700 text-white" onClick={() => statusMutation.mutate({ id: e.id, status: "called" })}>
                              <Play className="mr-1 h-2.5 w-2.5" /> Call
                            </Button>
                            <Button size="sm" variant="outline" className="h-6 px-1.5 text-[10px]" onClick={() => statusMutation.mutate({ id: e.id, status: "on_hold" })} title="Hold">
                              <Pause className="h-2.5 w-2.5" />
                            </Button>
                            <Button size="sm" variant="outline" className="h-6 px-1.5 text-[10px] text-rose-600" onClick={() => statusMutation.mutate({ id: e.id, status: "skipped" })} title="Skip">
                              <SkipForward className="h-2.5 w-2.5" />
                            </Button>
                          </>
                        )}
                        {col.id === "called" && (
                          <>
                            {(isDoctor || user?.role === "admin") && (
                              <Button size="sm" className="h-6 px-2 text-[10px] bg-teal-700 hover:bg-teal-800 text-white" onClick={() => startConsultMutation.mutate(e.appointment_id)}>
                                <Stethoscope className="mr-1 h-2.5 w-2.5" /> Consult
                              </Button>
                            )}
                            <Button size="sm" variant="outline" className="h-6 px-2 text-[10px] text-rose-600" onClick={() => statusMutation.mutate({ id: e.id, status: "skipped" })}>
                              Skip
                            </Button>
                          </>
                        )}
                        {(col.id === "skipped" || col.id === "on_hold") && (
                          <Button size="sm" className="h-6 px-2 text-[10px] bg-amber-600 hover:bg-amber-700 text-white" onClick={() => statusMutation.mutate({ id: e.id, status: "waiting" })}>
                            <RotateCcw className="mr-1 h-2.5 w-2.5" /> Recall
                          </Button>
                        )}
                        {col.id === "in_consultation" && (isDoctor || user?.role === "admin") && (
                          <Button size="sm" className="h-6 px-2 text-[10px] bg-teal-700 hover:bg-teal-800 text-white" onClick={() => startConsultMutation.mutate(e.appointment_id)}>
                            <UserCheck className="mr-1 h-2.5 w-2.5" /> Open Visit
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                  {colEntries.length === 0 && (
                    <div className="py-8 text-center text-[11px] text-slate-400">No patients</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
