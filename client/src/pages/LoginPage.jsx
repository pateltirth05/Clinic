import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, ArrowLeft, Lock, Mail } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getErrorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

const DEMO_ACCOUNTS = [
  { role: "Admin", email: "admin@clinicbundal.com" },
  { role: "Reception", email: "reception@gmail.com" },
  { role: "Dr. Aarav (GP)", email: "doctor1@gmail.com" },
  { role: "Dr. Priya (Derm)", email: "doctor2@gmail.com" },
  { role: "Dr. Rohan (Cardio)", email: "doctor3@gmail.com" },
  { role: "Pharmacist", email: "pharmacy@gmail.com" },
  { role: "Lab Tech", email: "lab@gmail.com" },
  { role: "Accountant", email: "accountant@gmail.com" },
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("admin@clinicbundal.com");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(email, password);
      toast.success("Signed in to Clinic Bundal");
      navigate("/app/dashboard");
    } catch (err) {
      toast.error(getErrorMessage(err, "Invalid email or password"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f8f9] flex flex-col">
      <div className="p-4 sm:p-6">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Patient Booking Portal
        </Link>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs md:grid-cols-5">
          {/* Left brand panel */}
          <div className="hidden md:flex md:col-span-2 flex-col justify-between bg-slate-900 p-8 text-white">
            <div>
              <div className="flex items-center gap-2.5">
                <img
                  src="https://bundals.com/assets/img/plush/ind-medical.webp?v=3"
                  alt="Clinic Bundal logo"
                  className="h-10 w-10 rounded-lg object-contain bg-white p-0.5 shadow-xs"
                />
                <div>
                  <div className="text-[15px] font-semibold tracking-tight">Clinic Bundal</div>
                  <div className="text-[11px] text-slate-400">Healthcare ERP</div>
                </div>
              </div>
              <h2 className="mt-10 text-xl font-semibold leading-snug">
                One connected workspace for your entire clinic.
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                Appointments, live reception queues, doctor consultations, FEFO pharmacy inventory, laboratory
                diagnostics, and department billing — synchronized in real time.
              </p>
            </div>
            <div className="rounded-lg border border-slate-700/80 bg-slate-800/60 p-3.5 text-[11px] text-slate-300">
              <div className="font-semibold text-white mb-1">Demo Credentials</div>
              Select any staff role on the right to populate its email. See README / prompt docs for the seeded demo
              password.
            </div>
          </div>

          {/* Right form panel */}
          <div className="md:col-span-3 p-6 sm:p-9">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">Staff Sign In</h1>
            <p className="mt-1 text-xs text-slate-500">Enter your clinic credentials to open your workspace.</p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <Label className="text-xs">Work Email</Label>
                <div className="relative mt-1">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9 h-10 text-sm"
                    placeholder="name@clinicbundal.com"
                  />
                </div>
              </div>

              <div>
                <Label className="text-xs">Password</Label>
                <div className="relative mt-1">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9 h-10 text-sm"
                    placeholder="Enter your password"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full h-10 bg-teal-700 hover:bg-teal-800 text-white font-medium"
              >
                {submitting ? "Signing in..." : "Sign in to Workspace"}
              </Button>
            </form>

            {/* Quick Role Selector */}
            <div className="mt-6 pt-5 border-t border-slate-100">
              <div className="text-[11px] font-medium text-slate-500 mb-2">Quick-fill demo account email:</div>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => setEmail(acc.email)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      email === acc.email
                        ? "border-teal-600 bg-teal-50 text-teal-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {acc.role}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
