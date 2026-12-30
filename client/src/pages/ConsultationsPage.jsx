import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, ClipboardList, FlaskConical, Mic, Pill, Sparkles, Trash2, Zap } from "lucide-react";
import { api, getErrorMessage } from "@/lib/api";
import { addDaysISO, formatDateTime, todayISO } from "@/lib/format";
import { EmptyState, PageHeader, SectionCard, StatusPill } from "@/components/ui-helpers";
import { VoiceMicButton } from "@/components/VoiceMicButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

const QUICK_TEMPLATES = [
  {
    label: "Viral Fever",
    chief_complaint: "Fever & body ache",
    symptoms: "Fever for 2 days, mild headache, fatigue",
    diagnosis: "Acute Viral Fever",
    treatment_plan: "Rest, adequate hydration, lukewarm sponging, review if fever persists >3 days",
    medicines: [{ name: "Paracetamol", morning: 1, afternoon: 1, night: 1, duration_days: 3, instructions: "After food" }],
    followUpDays: 3,
  },
  {
    label: "URTI / Cough",
    chief_complaint: "Cough & sore throat",
    symptoms: "Dry cough, throat irritation, mild nasal congestion",
    diagnosis: "Upper Respiratory Tract Infection",
    treatment_plan: "Warm saline gargles, steam inhalation, plenty of warm fluids",
    medicines: [
      { name: "Cetirizine", morning: 0, afternoon: 0, night: 1, duration_days: 5, instructions: "At bedtime" },
      { name: "Paracetamol", morning: 1, afternoon: 0, night: 1, duration_days: 3, instructions: "After food" },
    ],
    followUpDays: 5,
  },
  {
    label: "Acidity / GERD",
    chief_complaint: "Burning chest & acidity",
    symptoms: "Epigastric burning, sour belching after meals",
    diagnosis: "Acute Gastritis / GERD",
    treatment_plan: "Avoid spicy/oily foods, small frequent meals, do not lie down immediately after eating",
    medicines: [{ name: "Pantoprazole", morning: 1, afternoon: 0, night: 0, duration_days: 7, instructions: "Before breakfast" }],
    followUpDays: 7,
  },
  {
    label: "Skin Allergy",
    chief_complaint: "Itchy skin rash",
    symptoms: "Mild redness and itching on forearms/neck",
    diagnosis: "Allergic Contact Dermatitis",
    treatment_plan: "Avoid trigger soaps/fragrances, keep skin moisturized",
    medicines: [
      { name: "Cetirizine", morning: 0, afternoon: 0, night: 1, duration_days: 5, instructions: "After food" },
      { name: "Hydrocortisone Cream", morning: 1, afternoon: 0, night: 1, duration_days: 7, instructions: "Thin layer twice daily" },
    ],
    followUpDays: 7,
  },
  {
    label: "BP Follow-up",
    chief_complaint: "Routine BP review",
    symptoms: "No chest pain, dizziness, or palpitations",
    diagnosis: "Essential Hypertension — Controlled",
    treatment_plan: "Continue low-salt diet, daily brisk walk, regular home BP log",
    medicines: [],
    followUpDays: 30,
  },
];

const QUICK_DIAGNOSES = [
  "Acute Viral Fever",
  "URTI",
  "Acute Gastritis",
  "Allergic Rhinitis",
  "Hypertension Follow-up",
  "Diabetes Follow-up",
  "Migraine",
  "Muscular Back Pain",
];

const DOSAGE_PRESETS = [
  { label: "1-0-1", m: 1, a: 0, n: 1 },
  { label: "1-1-1", m: 1, a: 1, n: 1 },
  { label: "1-0-0", m: 1, a: 0, n: 0 },
  { label: "0-0-1", m: 0, a: 0, n: 1 },
];

const QUICK_MED_NAMES = ["Paracetamol", "Azithromycin", "Cetirizine", "Pantoprazole", "Ibuprofen", "Amoxicillin"];

export default function ConsultationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const activeId = searchParams.get("id");

  const [form, setForm] = useState({
    chief_complaint: "",
    symptoms: "",
    examination_notes: "",
    diagnosis: "",
    treatment_plan: "",
    doctor_notes: "",
    blood_pressure: "",
    temperature: "",
    pulse: "",
    weight: "",
    oxygen_saturation: "",
    follow_up_date: "",
    prescription_instructions: "",
  });

  const [rxItems, setRxItems] = useState([]);
  const [medSearch, setMedSearch] = useState("");
  const [selectedLabIds, setSelectedLabIds] = useState([]);
  const [voiceLang, setVoiceLang] = useState("en-IN");
  const [voiceDraft, setVoiceDraft] = useState("");
  const [voiceInterim, setVoiceInterim] = useState("");

  const appendField = (field, text) => {
    if (!text) return;
    setForm((prev) => ({
      ...prev,
      [field]: prev[field]?.trim() ? `${prev[field].trim()} ${text}` : text,
    }));
  };

  const moveDraftTo = (field, label) => {
    if (!voiceDraft.trim()) return toast.error("Dictate or type a note first.");
    appendField(field, voiceDraft.trim());
    setVoiceDraft("");
    setVoiceInterim("");
    toast.success(`Added note to ${label} — review before completing.`);
  };

  const { data: consultsData } = useQuery({
    queryKey: ["consultations"],
    queryFn: async () => (await api.get("/consultations")).data,
  });

  const { data: queueData } = useQuery({
    queryKey: ["queue", "consult-list"],
    queryFn: async () => (await api.get("/queue", { params: { date: todayISO() } })).data,
  });

  const { data: detailData } = useQuery({
    queryKey: ["consultation-detail", activeId],
    enabled: Boolean(activeId),
    queryFn: async () => (await api.get(`/consultations/${activeId}`)).data,
  });

  const { data: allMedsData } = useQuery({
    queryKey: ["medicines", "all"],
    queryFn: async () => (await api.get("/pharmacy/medicines")).data,
  });

  const { data: medsData } = useQuery({
    queryKey: ["medicines", medSearch],
    queryFn: async () => (await api.get("/pharmacy/medicines", { params: medSearch ? { search: medSearch } : {} })).data,
  });

  const { data: labTestsData } = useQuery({
    queryKey: ["lab-tests"],
    queryFn: async () => (await api.get("/lab/tests")).data,
  });

  useEffect(() => {
    const c = detailData?.consultation;
    if (c) {
      setForm({
        chief_complaint: c.chief_complaint || "",
        symptoms: c.symptoms || "",
        examination_notes: c.examination_notes || "",
        diagnosis: c.diagnosis || "",
        treatment_plan: c.treatment_plan || "",
        doctor_notes: c.doctor_notes || "",
        blood_pressure: c.blood_pressure || "",
        temperature: c.temperature || "",
        pulse: c.pulse || "",
        weight: c.weight || "",
        oxygen_saturation: c.oxygen_saturation || "",
        follow_up_date: c.follow_up_date ? String(c.follow_up_date).slice(0, 10) : "",
        prescription_instructions: "",
      });
    }
  }, [detailData?.consultation?.id]);

  const startMutation = useMutation({
    mutationFn: (appointmentId) => api.post("/consultations/start", { appointmentId }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["consultations"] });
      setSearchParams({ id: res.data.consultation.id });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const completeMutation = useMutation({
    mutationFn: (payload) => api.post(`/consultations/${activeId}/complete`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["consultations"] });
      queryClient.invalidateQueries({ queryKey: ["consultation-detail", activeId] });
      queryClient.invalidateQueries({ queryKey: ["queue"] });
      queryClient.invalidateQueries({ queryKey: ["prescriptions"] });
      queryClient.invalidateQueries({ queryKey: ["lab-orders"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Consultation completed! Prescription sent to Pharmacy & invoice created (unpaid).");
      setRxItems([]);
      setSelectedLabIds([]);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const allMedicines = allMedsData?.medicines || [];

  const addMedicine = (med, overrides = {}) => {
    setRxItems((prev) => [
      ...prev,
      {
        medicine_id: med.id,
        medicine_name: med.name,
        strength: med.strength || "",
        dosage_form: med.dosage_form || "",
        morning: overrides.morning ?? 1,
        afternoon: overrides.afternoon ?? 0,
        night: overrides.night ?? 1,
        duration_days: overrides.duration_days ?? 5,
        instructions: overrides.instructions ?? "After food",
      },
    ]);
    setMedSearch("");
  };

  const applyTemplate = (tpl) => {
    setForm((prev) => ({
      ...prev,
      chief_complaint: tpl.chief_complaint,
      symptoms: tpl.symptoms,
      diagnosis: tpl.diagnosis,
      treatment_plan: tpl.treatment_plan,
      follow_up_date: tpl.followUpDays ? addDaysISO(tpl.followUpDays) : prev.follow_up_date,
    }));
    const matched = [];
    for (const tm of tpl.medicines) {
      const found = allMedicines.find((m) => m.name.toLowerCase().includes(tm.name.toLowerCase()));
      if (found) {
        matched.push({
          medicine_id: found.id,
          medicine_name: found.name,
          strength: found.strength || "",
          dosage_form: found.dosage_form || "",
          morning: tm.morning,
          afternoon: tm.afternoon,
          night: tm.night,
          duration_days: tm.duration_days,
          instructions: tm.instructions,
        });
      }
    }
    if (matched.length > 0) setRxItems(matched);
    toast.success(`Applied "${tpl.label}" template — review and adjust if needed.`);
  };

  const handleComplete = () => {
    if (!form.diagnosis.trim() && !form.chief_complaint.trim()) {
      return toast.error("Please record a chief complaint or diagnosis (or tap a Quick Template).");
    }
    completeMutation.mutate({
      ...form,
      temperature: form.temperature ? Number(form.temperature) : null,
      pulse: form.pulse ? Number(form.pulse) : null,
      weight: form.weight ? Number(form.weight) : null,
      oxygen_saturation: form.oxygen_saturation ? Number(form.oxygen_saturation) : null,
      follow_up_date: form.follow_up_date || null,
      prescription_items: rxItems,
      lab_test_ids: selectedLabIds,
      create_invoice: true,
    });
  };

  const consultations = consultsData?.consultations || [];
  const waitingQueue = (queueData?.entries || []).filter((e) => ["waiting", "called", "in_consultation"].includes(e.status));
  const activeConsult = detailData?.consultation;
  const medicines = medsData?.medicines || [];
  const labTests = labTestsData?.tests || [];
  const quickMeds = QUICK_MED_NAMES.map((name) =>
    allMedicines.find((m) => m.name.toLowerCase() === name.toLowerCase())
  ).filter(Boolean);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Consultation Workspace"
        description="Tap a quick template or diagnosis chip to finish routine visits in seconds"
      />

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left List */}
        <div className="lg:col-span-4 space-y-4">
          <SectionCard title="Today's Active Queue" description="Click to start consultation">
            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {waitingQueue.map((q) => (
                <button
                  key={q.id}
                  onClick={() => startMutation.mutate(q.appointment_id)}
                  className="w-full px-4 py-2.5 text-left hover:bg-teal-50/60 flex items-center justify-between transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      <span className="font-mono text-teal-700 mr-1.5">{q.token_label}</span>
                      {q.patient_name}
                    </div>
                    <div className="text-[11px] text-slate-500">{q.reason || "General consultation"}</div>
                  </div>
                  <StatusPill status={q.status} className="text-[10px]" />
                </button>
              ))}
              {waitingQueue.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-400">No waiting patients right now.</div>
              )}
            </div>
          </SectionCard>

          <SectionCard title="Recent Consultations">
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {consultations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSearchParams({ id: c.id })}
                  className={`w-full px-4 py-3 text-left transition-colors ${
                    activeId === c.id ? "bg-teal-50 border-l-2 border-teal-700" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">{c.patient_name}</span>
                    <StatusPill status={c.status} className="text-[10px]" />
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600 truncate">{c.diagnosis || c.chief_complaint || "Draft visit"}</div>
                  <div className="mt-0.5 text-[10px] text-slate-400">{formatDateTime(c.created_at)}</div>
                </button>
              ))}
            </div>
          </SectionCard>
        </div>

        {/* Right Workspace */}
        <div className="lg:col-span-8">
          {!activeId || !activeConsult ? (
            <EmptyState
              icon={ClipboardList}
              title="Select a patient to consult"
              description="Choose a waiting patient from the active queue or open a recent consultation on the left."
            />
          ) : (
            <div className="space-y-4">
              {/* Patient Banner */}
              <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900">{activeConsult.patient_name}</h2>
                    <StatusPill status={activeConsult.status} />
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {activeConsult.patient_phone} · {activeConsult.patient_gender || "—"} · Blood: {activeConsult.patient_blood_group || "—"}
                  </div>
                </div>
                {activeConsult.patient_allergies && activeConsult.patient_allergies !== "None" && (
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
                    <AlertCircle className="h-3.5 w-3.5" /> Allergy: {activeConsult.patient_allergies}
                  </div>
                )}
              </div>

              {/* 1-Click Quick Templates */}
              <div className="rounded-lg border border-teal-200/80 bg-teal-50/40 p-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 mr-1">
                  <Zap className="h-3.5 w-3.5" /> 1-Click Fill:
                </span>
                {QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    className="rounded-full border border-teal-200 bg-white px-3 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-700 hover:text-white hover:border-teal-700 transition-colors cursor-pointer"
                  >
                    <Sparkles className="inline h-3 w-3 mr-1" />
                    {tpl.label}
                  </button>
                ))}
              </div>

              {/* Voice Typing & Manual Review Scratchpad */}
              <SectionCard
                title={
                  <span className="inline-flex items-center gap-1.5">
                    <Mic className="h-3.5 w-3.5 text-teal-700" /> Voice Typing & Manual Review Note
                  </span>
                }
                description="Speak or type freely, edit manually to verify, then send to any field before completing"
                actions={
                  <div className="flex items-center gap-1.5">
                    <select
                      value={voiceLang}
                      onChange={(e) => setVoiceLang(e.target.value)}
                      className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                      title="Dictation language"
                    >
                      <option value="en-IN">English (IN)</option>
                      <option value="en-US">English (US)</option>
                      <option value="hi-IN">Hindi (IN)</option>
                    </select>
                    <VoiceMicButton
                      lang={voiceLang}
                      label="Dictate"
                      onTranscript={(txt) => setVoiceDraft((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))}
                      onInterim={setVoiceInterim}
                    />
                  </div>
                }
              >
                <div className="p-3.5 space-y-2.5">
                  <Textarea
                    rows={2}
                    value={voiceDraft}
                    onChange={(e) => setVoiceDraft(e.target.value)}
                    placeholder="Tap 'Dictate' and speak (e.g. 'Mild fever for 3 days, throat pain, advise rest and Paracetamol') or type manually to review..."
                    className="text-xs bg-slate-50/50"
                  />
                  {voiceInterim && (
                    <div className="text-[11px] italic text-teal-700 px-1">Hearing: {voiceInterim}</div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-medium text-slate-400">Apply to:</span>
                      {[
                        { field: "chief_complaint", label: "Complaint" },
                        { field: "diagnosis", label: "Diagnosis" },
                        { field: "symptoms", label: "Symptoms" },
                        { field: "treatment_plan", label: "Treatment Plan" },
                      ].map((t) => (
                        <button
                          key={t.field}
                          type="button"
                          onClick={() => moveDraftTo(t.field, t.label)}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:border-teal-500 hover:bg-teal-50 hover:text-teal-800 cursor-pointer"
                        >
                          → {t.label}
                        </button>
                      ))}
                    </div>
                    {voiceDraft && (
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceDraft("");
                          setVoiceInterim("");
                        }}
                        className="text-[10px] font-medium text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        Clear note
                      </button>
                    )}
                  </div>
                </div>
              </SectionCard>

              {/* Vitals & Clinical Notes */}
              <SectionCard title="Vitals & Clinical Assessment" description="Vitals are optional — fill only what's needed">
                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div>
                      <Label className="text-[11px]">BP (mmHg)</Label>
                      <Input value={form.blood_pressure} onChange={(e) => setForm({ ...form, blood_pressure: e.target.value })} placeholder="120/80" className="mt-1 h-8 text-xs" />
                    </div>
                    <div>
                      <Label className="text-[11px]">Temp (°F)</Label>
                      <Input value={form.temperature} onChange={(e) => setForm({ ...form, temperature: e.target.value })} placeholder="98.6" className="mt-1 h-8 text-xs" />
                    </div>
                    <div>
                      <Label className="text-[11px]">Pulse (bpm)</Label>
                      <Input value={form.pulse} onChange={(e) => setForm({ ...form, pulse: e.target.value })} placeholder="76" className="mt-1 h-8 text-xs" />
                    </div>
                    <div>
                      <Label className="text-[11px]">Weight (kg)</Label>
                      <Input value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} placeholder="70" className="mt-1 h-8 text-xs" />
                    </div>
                    <div>
                      <Label className="text-[11px]">SpO2 (%)</Label>
                      <Input value={form.oxygen_saturation} onChange={(e) => setForm({ ...form, oxygen_saturation: e.target.value })} placeholder="99" className="mt-1 h-8 text-xs" />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Chief Complaint</Label>
                        <VoiceMicButton lang={voiceLang} onTranscript={(t) => appendField("chief_complaint", t)} />
                      </div>
                      <Input value={form.chief_complaint} onChange={(e) => setForm({ ...form, chief_complaint: e.target.value })} placeholder="e.g. Fever for 2 days" className="mt-1 h-9 text-xs" />
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Diagnosis / Assessment *</Label>
                        <VoiceMicButton lang={voiceLang} onTranscript={(t) => appendField("diagnosis", t)} />
                      </div>
                      <Input value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} placeholder="Tap a chip below, speak, or type" className="mt-1 h-9 text-xs" />
                    </div>
                  </div>

                  {/* Quick Diagnosis Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_DIAGNOSES.map((dx) => (
                      <button
                        key={dx}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, diagnosis: dx }))}
                        className={`rounded-md border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                          form.diagnosis === dx
                            ? "border-teal-700 bg-teal-700 text-white"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:border-teal-400"
                        }`}
                      >
                        {dx}
                      </button>
                    ))}
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Symptoms (Optional)</Label>
                        <VoiceMicButton lang={voiceLang} onTranscript={(t) => appendField("symptoms", t)} />
                      </div>
                      <Textarea rows={2} value={form.symptoms} onChange={(e) => setForm({ ...form, symptoms: e.target.value })} className="mt-1 text-xs" />
                    </div>
                    <div>
                      <div className="flex items-center justify-between">
                        <Label className="text-xs">Treatment Plan (Optional)</Label>
                        <VoiceMicButton lang={voiceLang} onTranscript={(t) => appendField("treatment_plan", t)} />
                      </div>
                      <Textarea rows={2} value={form.treatment_plan} onChange={(e) => setForm({ ...form, treatment_plan: e.target.value })} className="mt-1 text-xs" />
                    </div>
                  </div>
                </div>
              </SectionCard>

              {/* Prescription Builder */}
              <SectionCard title="Prescription Builder" description="Tap a common medicine or search · One-click 1-0-1 / 1-1-1 dosage & duration">
                <div className="p-4 space-y-3">
                  {/* Quick-Add Common Medicines */}
                  {quickMeds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400 mr-1">Quick add:</span>
                      {quickMeds.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => addMedicine(m)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-500 hover:bg-teal-50 hover:text-teal-800 transition-colors cursor-pointer"
                        >
                          + {m.name} {m.strength}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="relative">
                    <Pill className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <Input
                      placeholder="Search medicine catalogue (e.g. Paracetamol, Azithromycin)..."
                      value={medSearch}
                      onChange={(e) => setMedSearch(e.target.value)}
                      className="pl-8 h-9 text-xs"
                    />
                    {medSearch.trim().length > 0 && (
                      <div className="absolute z-20 mt-1 w-full rounded-md border border-slate-200 bg-white shadow-md max-h-48 overflow-y-auto divide-y">
                        {medicines.slice(0, 8).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => addMedicine(m)}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-teal-50 flex items-center justify-between"
                          >
                            <span>
                              <span className="font-semibold text-slate-900">{m.name}</span>{" "}
                              <span className="text-slate-500">{m.strength} · {m.dosage_form}</span>
                            </span>
                            <span className={`text-[10px] font-medium ${m.available_stock > m.reorder_level ? "text-emerald-700" : "text-amber-700"}`}>
                              Stock: {m.available_stock}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {rxItems.length > 0 && (
                    <div className="space-y-2">
                      {rxItems.map((it, idx) => {
                        const qty = Math.max(1, ((it.morning || 0) + (it.afternoon || 0) + (it.night || 0)) * (it.duration_days || 1));
                        const doseStr = `${it.morning}-${it.afternoon}-${it.night}`;
                        return (
                          <div key={idx} className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 space-y-2 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-semibold text-slate-900">{it.medicine_name}</span>{" "}
                                <span className="text-[11px] text-slate-500">{it.strength} · {it.dosage_form}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] font-semibold text-teal-700">
                                  {doseStr} · {it.duration_days}d ({qty} qty)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setRxItems(rxItems.filter((_, i) => i !== idx))}
                                  className="text-rose-500 hover:text-rose-700 p-1"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {/* 1-Click Dosage Presets */}
                              <div className="flex items-center gap-1">
                                {DOSAGE_PRESETS.map((p) => (
                                  <button
                                    key={p.label}
                                    type="button"
                                    onClick={() => {
                                      const copy = [...rxItems];
                                      copy[idx].morning = p.m;
                                      copy[idx].afternoon = p.a;
                                      copy[idx].night = p.n;
                                      setRxItems(copy);
                                    }}
                                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium cursor-pointer ${
                                      doseStr === p.label ? "border-teal-700 bg-teal-700 text-white" : "border-slate-200 bg-white text-slate-600"
                                    }`}
                                  >
                                    {p.label}
                                  </button>
                                ))}
                              </div>

                              {/* 1-Click Duration Pills */}
                              <div className="flex items-center gap-1">
                                {[3, 5, 7, 14, 30].map((d) => (
                                  <button
                                    key={d}
                                    type="button"
                                    onClick={() => {
                                      const copy = [...rxItems];
                                      copy[idx].duration_days = d;
                                      setRxItems(copy);
                                    }}
                                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                                      it.duration_days === d ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-600"
                                    }`}
                                  >
                                    {d}d
                                  </button>
                                ))}
                              </div>

                              {/* Meal timing */}
                              <select
                                value={it.instructions}
                                onChange={(e) => {
                                  const copy = [...rxItems];
                                  copy[idx].instructions = e.target.value;
                                  setRxItems(copy);
                                }}
                                className="h-6 rounded border border-slate-200 bg-white px-1.5 text-[10px] ml-auto"
                              >
                                <option>After food</option>
                                <option>Before breakfast</option>
                                <option>At bedtime</option>
                                <option>SOS (If needed)</option>
                                <option>Thin layer twice daily</option>
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </SectionCard>

              {/* Lab Orders */}
              <SectionCard title="Order Laboratory Tests" description="Optional diagnostics sent directly to Lab Technician dashboard">
                <div className="p-4 grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                  {labTests.map((t) => {
                    const checked = selectedLabIds.includes(t.id);
                    return (
                      <label
                        key={t.id}
                        className={`flex items-center gap-2 rounded-md border p-2 text-xs cursor-pointer transition-colors ${
                          checked ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedLabIds((prev) =>
                              prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                            )
                          }
                        />
                        <FlaskConical className="h-3 w-3 text-slate-400 shrink-0" />
                        <span className="truncate font-medium">{t.name}</span>
                      </label>
                    );
                  })}
                </div>
              </SectionCard>

              {/* Complete Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Label className="text-xs">Follow-up:</Label>
                  <Input
                    type="date"
                    value={form.follow_up_date}
                    onChange={(e) => setForm({ ...form, follow_up_date: e.target.value })}
                    className="h-8 w-36 text-xs"
                  />
                  {[
                    { label: "+3d", days: 3 },
                    { label: "+5d", days: 5 },
                    { label: "+7d", days: 7 },
                    { label: "+1m", days: 30 },
                  ].map((f) => (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, follow_up_date: addDaysISO(f.days) }))}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-600 hover:border-teal-500 hover:text-teal-800 cursor-pointer"
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <Button
                  onClick={handleComplete}
                  disabled={completeMutation.isPending}
                  className="bg-teal-700 hover:bg-teal-800 text-white"
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  {completeMutation.isPending ? "Completing..." : "Complete Consultation & Send to Pharmacy"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
