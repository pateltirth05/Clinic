import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { SocketProvider } from "@/context/SocketContext";
import AppShell from "@/components/AppShell";
import LandingPage from "@/pages/public/LandingPage";
import TrackAppointmentPage from "@/pages/public/TrackAppointmentPage";
import LoginPage from "@/pages/LoginPage";
import DashboardPage from "@/pages/DashboardPage";
import AppointmentsPage from "@/pages/AppointmentsPage";
import QueuePage from "@/pages/QueuePage";
import PatientsPage from "@/pages/PatientsPage";
import DoctorsPage from "@/pages/DoctorsPage";
import ConsultationsPage from "@/pages/ConsultationsPage";
import PrescriptionsPage from "@/pages/PrescriptionsPage";
import PharmacyPage from "@/pages/PharmacyPage";
import InventoryPage from "@/pages/InventoryPage";
import PurchasesPage from "@/pages/PurchasesPage";
import LaboratoryPage from "@/pages/LaboratoryPage";
import BillingPage from "@/pages/BillingPage";
import { AuditLogsPage, EmployeesPage, SettingsPage } from "@/pages/ManagementPages";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f6f8f9] text-sm text-slate-500">
        Loading Clinic Bundal...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SocketProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Patient Booking & Tracking */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/track/:token" element={<TrackAppointmentPage />} />
              <Route path="/login" element={<LoginPage />} />

              {/* Authenticated ERP Shell */}
              <Route
                path="/app"
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/app/dashboard" replace />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="appointments" element={<AppointmentsPage />} />
                <Route path="queue" element={<QueuePage />} />
                <Route path="patients" element={<PatientsPage />} />
                <Route path="doctors" element={<DoctorsPage />} />
                <Route path="consultations" element={<ConsultationsPage />} />
                <Route path="prescriptions" element={<PrescriptionsPage />} />
                <Route path="pharmacy" element={<PharmacyPage />} />
                <Route path="inventory" element={<InventoryPage />} />
                <Route path="purchases" element={<PurchasesPage />} />
                <Route path="laboratory" element={<LaboratoryPage />} />
                <Route path="billing" element={<BillingPage />} />
                <Route path="employees" element={<EmployeesPage />} />
                <Route path="audit-logs" element={<AuditLogsPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
          <Toaster position="top-right" richColors closeButton />
        </SocketProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
