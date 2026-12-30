import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  FlaskConical,
  ListOrdered,
  Pill,
  Receipt,
  Stethoscope,
  Users,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  Legend,
} from "recharts";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { formatCurrency, formatDateTime, ROLE_LABELS } from "@/lib/format";
import { KpiCard, PageHeader, SectionCard, StatusPill } from "@/components/ui-helpers";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function DashboardPage() {
  const { user } = useAuth();
  const role = user?.role;

  const { data, isLoading } = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => (await api.get("/dashboard/stats")).data,
    refetchInterval: 30000,
  });

  const stats = data?.stats;

  if (isLoading || !stats) {
    return (
      <div className="space-y-4">
        <div className="h-12 w-64 animate-pulse rounded-md bg-slate-200/70" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-lg border bg-white" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-lg border bg-white" />
      </div>
    );
  }

  const todayAppts = stats.todayAppointments || {};
  const q = stats.queue || {};
  const rev = stats.revenue || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Good day, ${user?.full_name?.split(" ")[0] || "Team"}`}
        description={`${ROLE_LABELS[role] || role} workspace · Real-time clinic operations at a glance`}
        actions={
          <div className="flex flex-wrap gap-2">
            {(role === "admin" || role === "receptionist") && (
              <Link to="/app/appointments">
                <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white h-8 text-xs">
                  <CalendarDays className="mr-1.5 h-3.5 w-3.5" /> Manage Appointments
                </Button>
              </Link>
            )}
            {(role === "admin" || role === "receptionist" || role === "doctor") && (
              <Link to="/app/queue">
                <Button size="sm" variant="outline" className="h-8 text-xs">
                  <ListOrdered className="mr-1.5 h-3.5 w-3.5" /> Live Queue
                </Button>
              </Link>
            )}
            {role === "pharmacist" && (
              <Link to="/app/pharmacy">
                <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white h-8 text-xs">
                  <Pill className="mr-1.5 h-3.5 w-3.5" /> Open Pharmacy Orders
                </Button>
              </Link>
            )}
            {role === "lab_technician" && (
              <Link to="/app/laboratory">
                <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white h-8 text-xs">
                  <FlaskConical className="mr-1.5 h-3.5 w-3.5" /> Open Lab Queue
                </Button>
              </Link>
            )}
            {role === "accountant" && (
              <Link to="/app/billing">
                <Button size="sm" className="bg-teal-700 hover:bg-teal-800 text-white h-8 text-xs">
                  <Receipt className="mr-1.5 h-3.5 w-3.5" /> Billing & Payments
                </Button>
              </Link>
            )}
          </div>
        }
      />

      {/* Primary KPI Row tailored by Role */}
      {role === "pharmacist" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Pending Prescriptions" value={stats.prescriptions?.pending || 0} subtext={`${stats.prescriptions?.partial || 0} partially dispensed`} icon={Pill} accent="amber" />
            <KpiCard label="Completed Dispensings" value={stats.prescriptions?.dispensed || 0} subtext="Fulfilled prescriptions" icon={CheckCircle2} accent="emerald" />
            <KpiCard label="Low-Stock Medicines" value={stats.lowStockCount || 0} subtext="At or below reorder level" icon={AlertTriangle} accent="rose" />
            <KpiCard label="Expiring Within 45d" value={stats.expiringSoonCount || 0} subtext="FEFO priority batches" icon={Clock} accent="sky" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Pharmacy Sales"
              value={formatCurrency(rev.pharmacy?.billed)}
              subtext={`Today: ${formatCurrency(stats.pharmacyToday?.billed)}`}
              icon={Receipt}
              accent="slate"
            />
            <KpiCard
              label="Total Paid (Collected)"
              value={formatCurrency(rev.pharmacy?.collected)}
              subtext={`Today: ${formatCurrency(stats.pharmacyToday?.collected)}`}
              icon={CheckCircle2}
              accent="emerald"
            />
            <KpiCard
              label="Remaining / Pending"
              value={formatCurrency(Math.max(0, (rev.pharmacy?.billed || 0) - (rev.pharmacy?.collected || 0)))}
              subtext="Unpaid & partial pharmacy invoices"
              icon={AlertTriangle}
              accent="rose"
            />
            <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-col justify-between">
              <div className="text-[12px] font-medium text-slate-500">Quick Pharmacy Actions</div>
              <div className="mt-3 flex flex-col gap-1.5">
                <Link to="/app/billing" className="text-xs font-semibold text-teal-700 hover:underline flex items-center justify-between">
                  Collect Pending Bills <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link to="/app/inventory" className="text-xs font-semibold text-slate-700 hover:underline flex items-center justify-between">
                  Add Stock Batch (FEFO) <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link to="/app/purchases" className="text-xs font-semibold text-slate-700 hover:underline flex items-center justify-between">
                  Create Purchase Order <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard
              title="Low-Stock Medicines"
              description="Medicines at or below reorder threshold"
              actions={<Link to="/app/inventory" className="text-xs font-medium text-teal-700 hover:underline">Manage Stock</Link>}
            >
              <div className="divide-y divide-slate-100">
                {(stats.lowStockItems || []).map((m) => (
                  <div key={m.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{m.name}</span>{" "}
                      <span className="text-slate-500">{m.strength}</span>
                    </div>
                    <span className="font-semibold text-rose-700 tabular-nums">
                      {m.available_stock} left (min {m.reorder_level})
                    </span>
                  </div>
                ))}
                {(stats.lowStockItems || []).length === 0 && (
                  <div className="p-5 text-center text-xs text-slate-400">All medicines are sufficiently stocked.</div>
                )}
              </div>
            </SectionCard>

            <SectionCard
              title="Batches Expiring Soon"
              description="Sell first using FEFO priority (within 45 days)"
              actions={<Link to="/app/inventory" className="text-xs font-medium text-teal-700 hover:underline">View Batches</Link>}
            >
              <div className="divide-y divide-slate-100">
                {(stats.expiringBatches || []).map((b) => (
                  <div key={b.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{b.medicine_name} {b.strength}</span>
                      <span className="ml-2 font-mono text-[10px] text-slate-400">{b.batch_number}</span>
                    </div>
                    <span className="text-amber-800 font-semibold tabular-nums">
                      {String(b.expiry_date).slice(0, 10)} ({b.quantity_available} qty)
                    </span>
                  </div>
                ))}
                {(stats.expiringBatches || []).length === 0 && (
                  <div className="p-5 text-center text-xs text-slate-400">No batches expiring in the next 45 days.</div>
                )}
              </div>
            </SectionCard>
          </div>
        </>
      ) : role === "lab_technician" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="New Lab Orders" value={stats.labOrders?.ordered || 0} subtext="Awaiting sample collection" icon={FlaskConical} accent="amber" />
          <KpiCard label="Samples Collected" value={stats.labOrders?.sample_collected || 0} subtext="Ready for processing" icon={Activity} accent="sky" />
          <KpiCard label="Processing" value={stats.labOrders?.processing || 0} subtext="In progress" icon={Clock} accent="teal" />
          <KpiCard label="Completed Reports" value={stats.labOrders?.completed || 0} subtext="Delivered to doctors" icon={CheckCircle2} accent="emerald" />
        </div>
      ) : role === "receptionist" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Today's Appointments"
              value={todayAppts.total || 0}
              subtext={`${todayAppts.upcoming || 0} upcoming · ${todayAppts.checked_in || 0} checked in`}
              icon={CalendarDays}
              accent="teal"
            />
            <KpiCard
              label="Waiting in Queue"
              value={q.waiting || 0}
              subtext={`${q.called || 0} called · ${q.in_consultation || 0} consulting`}
              icon={Clock}
              accent="amber"
            />
            <KpiCard
              label="Completed Today"
              value={todayAppts.completed || 0}
              subtext={`${q.skipped || 0} skipped · ${todayAppts.no_show || 0} no-shows`}
              icon={CheckCircle2}
              accent="emerald"
            />
            <KpiCard
              label="Registered Patients"
              value={stats.totalPatients || 0}
              subtext={`${stats.doctors?.length || 0} active doctors today`}
              icon={Users}
              accent="sky"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Consultation Billed"
              value={formatCurrency(rev.consultation?.billed)}
              subtext="Doctor consultation charges"
              icon={Stethoscope}
              accent="slate"
            />
            <KpiCard
              label="Consultation Collected"
              value={formatCurrency(rev.consultation?.collected)}
              subtext="Paid at reception desk"
              icon={CheckCircle2}
              accent="emerald"
            />
            <KpiCard
              label="Consultation Pending"
              value={formatCurrency(Math.max(0, (rev.consultation?.billed || 0) - (rev.consultation?.collected || 0)))}
              subtext="Unpaid & partial consult bills"
              icon={Receipt}
              accent="rose"
            />
            <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-col justify-between">
              <div className="text-[12px] font-medium text-slate-500">Quick Reception Actions</div>
              <div className="mt-3 flex flex-col gap-1.5">
                <Link to="/app/appointments" className="text-xs font-semibold text-teal-700 hover:underline flex items-center justify-between">
                  Book Walk-In / Check In <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link to="/app/queue" className="text-xs font-semibold text-slate-700 hover:underline flex items-center justify-between">
                  Open Live Queue Board <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link to="/app/billing" className="text-xs font-semibold text-slate-700 hover:underline flex items-center justify-between">
                  Collect Consultation Fees <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </>
      ) : role === "doctor" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="My Appointments Today"
              value={todayAppts.total || 0}
              subtext={`${todayAppts.completed || 0} completed · ${todayAppts.upcoming || 0} upcoming`}
              icon={CalendarDays}
              accent="teal"
            />
            <KpiCard
              label="Waiting in My Queue"
              value={q.waiting || 0}
              subtext={`${q.called || 0} called · ${q.in_consultation || 0} consulting`}
              icon={Clock}
              accent="amber"
            />
            <KpiCard
              label="Completed Today"
              value={todayAppts.completed || 0}
              subtext={`${q.skipped || 0} skipped patients`}
              icon={CheckCircle2}
              accent="emerald"
            />
            <KpiCard
              label="Tomorrow's Appointments"
              value={stats.doctorStats?.tomorrowCount || 0}
              subtext="Scheduled for tomorrow"
              icon={CalendarDays}
              accent="sky"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Consultations"
              value={stats.doctorStats?.totalConsultations || 0}
              subtext={`${stats.doctorStats?.uniquePatients || 0} unique patients seen`}
              icon={Stethoscope}
              accent="slate"
            />
            <KpiCard
              label="Prescriptions Issued"
              value={stats.doctorStats?.totalPrescriptions || 0}
              subtext="Sent to clinic pharmacy"
              icon={ClipboardList}
              accent="teal"
            />
            <KpiCard
              label="Pending Lab Reviews"
              value={stats.doctorStats?.pendingLabReviews || 0}
              subtext="Reports awaiting your review"
              icon={FlaskConical}
              accent={stats.doctorStats?.pendingLabReviews > 0 ? "rose" : "emerald"}
            />
            <KpiCard
              label="Consultation Revenue"
              value={formatCurrency(stats.doctorStats?.collected)}
              subtext={`Billed ${formatCurrency(stats.doctorStats?.billed)}`}
              icon={Receipt}
              accent="emerald"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <SectionCard
              title="My Upcoming Appointments"
              description="Next scheduled & checked-in visits"
              className="lg:col-span-8"
              actions={
                <Link to="/app/consultations" className="text-xs font-medium text-teal-700 hover:underline flex items-center gap-1">
                  Open Consultations <ArrowRight className="h-3 w-3" />
                </Link>
              }
            >
              <div className="divide-y divide-slate-100">
                {(stats.doctorStats?.upcomingAppointments || []).map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{a.patient_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {formatDateTime(a.starts_at)} · {a.reason || "General consultation"}
                      </div>
                    </div>
                    <StatusPill status={a.status} className="text-[10px]" />
                  </div>
                ))}
                {(stats.doctorStats?.upcomingAppointments || []).length === 0 && (
                  <div className="p-5 text-center text-xs text-slate-400">No upcoming appointments scheduled.</div>
                )}
              </div>
            </SectionCard>

            <div className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-4 flex flex-col justify-between">
              <div>
                <div className="text-[13px] font-semibold text-slate-900">Quick Actions</div>
                <p className="text-[11px] text-slate-500 mt-0.5">Jump straight into clinical work</p>
                <div className="mt-4 flex flex-col gap-2">
                  <Link to="/app/consultations" className="rounded-md border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 flex items-center justify-between">
                    Start Consultation <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link to="/app/queue" className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center justify-between">
                    View My Live Queue <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link to="/app/laboratory" className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center justify-between">
                    Review Lab Reports <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link to="/app/prescriptions" className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center justify-between">
                    Past Prescriptions <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label={role === "doctor" ? "My Appointments Today" : "Today's Appointments"}
            value={todayAppts.total || 0}
            subtext={`${todayAppts.completed || 0} completed · ${todayAppts.upcoming || 0} upcoming`}
            icon={CalendarDays}
            accent="teal"
          />
          <KpiCard
            label="Waiting in Queue"
            value={q.waiting || 0}
            subtext={`${q.called || 0} called · ${q.in_consultation || 0} in consultation`}
            icon={Clock}
            accent="amber"
          />
          <KpiCard
            label={role === "accountant" || role === "admin" ? "Total Collected Revenue" : "Completed Today"}
            value={
              role === "accountant" || role === "admin"
                ? formatCurrency(rev.totalCollected)
                : todayAppts.completed || 0
            }
            subtext={
              role === "accountant" || role === "admin"
                ? `${formatCurrency(rev.outstanding)} outstanding balance`
                : `${q.skipped || 0} skipped patients`
            }
            icon={role === "accountant" || role === "admin" ? Receipt : CheckCircle2}
            accent="emerald"
          />
          <KpiCard
            label="Total Patients"
            value={stats.totalPatients || 0}
            subtext={
              role === "doctor"
                ? "Clinic patient registry"
                : `${stats.lowStockCount || 0} low stock · ${stats.expiringSoonCount || 0} expiring`
            }
            icon={Users}
            accent="sky"
          />
        </div>
      )}

      {/* Separated Department Revenue Strip (Admin & Accountant) */}
      {(role === "admin" || role === "accountant") && (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Consultation Revenue</span>
              <Stethoscope className="h-3.5 w-3.5 text-teal-700" />
            </div>
            <div className="mt-1.5 text-xl font-semibold tabular-nums text-slate-900">
              {formatCurrency(rev.consultation?.collected)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Billed {formatCurrency(rev.consultation?.billed)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Pharmacy Revenue</span>
              <Pill className="h-3.5 w-3.5 text-sky-700" />
            </div>
            <div className="mt-1.5 text-xl font-semibold tabular-nums text-slate-900">
              {formatCurrency(rev.pharmacy?.collected)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Billed {formatCurrency(rev.pharmacy?.billed)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Laboratory Revenue</span>
              <FlaskConical className="h-3.5 w-3.5 text-amber-600" />
            </div>
            <div className="mt-1.5 text-xl font-semibold tabular-nums text-slate-900">
              {formatCurrency(rev.lab?.collected)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Billed {formatCurrency(rev.lab?.billed)}
            </div>
          </div>
        </div>
      )}

      {/* Charts for Admin & Accountant */}
      {(role === "admin" || role === "accountant") && (
        <div className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Revenue by Department (Last 7 Days)" description="Consultation, Pharmacy, and Laboratory billed totals">
            <div className="h-64 p-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.charts?.dailyRevenue || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="consultation" name="Consultation" stackId="a" fill="#0f766e" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="pharmacy" name="Pharmacy" stackId="a" fill="#0284c7" />
                  <Bar dataKey="lab" name="Laboratory" stackId="a" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard title="Appointment Volume Trend" description="Daily scheduled appointments across all doctors">
            <div className="h-64 p-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.charts?.appointmentTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="count" name="Appointments" stroke="#0f766e" fill="#ccfbf1" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>
      )}

      {/* Doctor Availability + Operational Alerts + Recent Activity */}
      <div className="grid gap-4 lg:grid-cols-12">
        <SectionCard
          title="Doctor Availability & Queues"
          description="Independent doctor-wise load for today"
          className="lg:col-span-7"
          actions={
            (role === "admin" || role === "receptionist") && (
              <Link to="/app/queue" className="text-xs font-medium text-teal-700 hover:underline flex items-center gap-1">
                Open Queue <ArrowRight className="h-3 w-3" />
              </Link>
            )
          }
        >
          <div className="divide-y divide-slate-100">
            {(stats.doctors || []).map((doc) => (
              <div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700 font-semibold text-xs border border-teal-100">
                    {doc.full_name.replace("Dr. ", "").slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-[13px] font-semibold text-slate-900">{doc.full_name}</div>
                    <div className="text-[11px] text-slate-500">{doc.specialization} · {formatCurrency(doc.consultation_fee)}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <div className="text-right">
                    <div className="font-semibold text-slate-800 tabular-nums">{doc.today_count} appts</div>
                    <div className="text-[11px] text-amber-700 tabular-nums">{doc.waiting_count} waiting</div>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      doc.is_available
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]"
                        : "border-amber-200 bg-amber-50 text-amber-700 text-[10px]"
                    }
                  >
                    {doc.is_available ? "Available" : "Delayed / Off"}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Recent Clinic Activity" description="Latest committed audit events" className="lg:col-span-5">
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {(stats.recentActivity || []).map((act) => (
              <div key={act.id} className="px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">{act.action}</span>
                  <StatusPill status={act.entity_type} className="text-[10px]" />
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{act.actor_name || "System"}</span>
                  <span>{formatDateTime(act.created_at)}</span>
                </div>
              </div>
            ))}
            {(stats.recentActivity || []).length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">No activity recorded yet.</div>
            )}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
