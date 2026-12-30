import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowLeft, CalendarDays, Clock, MapPin, RefreshCw, Ticket } from "lucide-react";
import { api } from "@/lib/api";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";

export default function TrackAppointmentPage() {
  const { token } = useParams();
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["track", token],
    queryFn: async () => (await api.get(`/public/track/${token}`)).data,
    refetchInterval: 15000,
  });

  const t = data?.tracking;

  return (
    <div className="min-h-screen bg-[#f6f8f9] py-10 px-4">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <img
              src="https://bundals.com/assets/img/plush/ind-medical.webp?v=3"
              alt="Clinic Bundal logo"
              className="h-8 w-8 rounded-lg object-contain bg-white border border-slate-200 p-0.5"
            />
            Clinic Bundal
          </Link>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        {isLoading ? (
          <div className="h-64 animate-pulse rounded-xl border bg-white" />
        ) : error || !t ? (
          <div className="rounded-xl border border-rose-200 bg-white p-8 text-center">
            <h1 className="text-lg font-semibold text-slate-900">Tracking link unavailable</h1>
            <p className="mt-1 text-sm text-slate-500">This link may be invalid or expired.</p>
            <Link to="/">
              <Button className="mt-4 bg-teal-700 hover:bg-teal-800 text-white">
                <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to Clinic Bundal
              </Button>
            </Link>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-5 flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Booking Reference
                </div>
                <div className="mt-0.5 font-mono text-lg font-bold text-slate-900">{t.bookingReference}</div>
              </div>
              <StatusPill status={t.status} className="text-xs px-3 py-1" />
            </div>

            {t.tokenLabel && (
              <div className="border-b border-teal-100 bg-teal-50/70 px-6 py-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-700 text-white">
                    <Ticket className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-teal-800 uppercase tracking-wide">Your Queue Token</div>
                    <div className="text-2xl font-bold text-teal-950 tabular-nums">{t.tokenLabel}</div>
                  </div>
                </div>
                <div className="text-right">
                  <StatusPill status={t.queueStatus} />
                  {t.queuePosition && (
                    <div className="mt-1 text-xs text-teal-800">
                      Position #{t.queuePosition} · Est. {t.estimatedWaitMinutes} mins
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="p-6 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-xs text-slate-400">Patient</div>
                  <div className="font-semibold text-slate-900">{t.patientName}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Doctor</div>
                  <div className="font-semibold text-slate-900">{t.doctorName}</div>
                  <div className="text-xs text-teal-700">{t.specialization}</div>
                </div>
                <div className="flex items-start gap-2">
                  <CalendarDays className="h-4 w-4 text-slate-400 mt-0.5" />
                  <div>
                    <div className="text-xs text-slate-400">Date & Time</div>
                    <div className="font-medium text-slate-800">{formatDateTime(t.startsAt)}</div>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Clock className="h-4 w-4 text-slate-400 mt-0.5" />
                  <div>
                    <div className="text-xs text-slate-400">Consultation Fee</div>
                    <div className="font-medium text-slate-800 tabular-nums">{formatCurrency(t.consultationFee)}</div>
                  </div>
                </div>
              </div>

              {t.reason && (
                <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 text-xs text-slate-600">
                  <span className="font-medium text-slate-800">Visit Reason: </span>
                  {t.reason}
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 flex items-start gap-2 text-xs text-slate-500">
                <MapPin className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-slate-700">{t.clinicName}</div>
                  <div>{t.clinicAddress} · {t.clinicPhone}</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
