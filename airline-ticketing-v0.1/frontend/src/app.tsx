import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ConfirmProvider } from "./components/common/confirm_provider";
import { ToastProvider } from "./components/common/toast_provider";
import { AdminLayout } from "./layouts/admin_layout";
import { MainLayout } from "./layouts/main_layout";
import { AircraftPage } from "./pages/admin/aircraft_page";
import { FlightsPage } from "./pages/admin/flights_page";
import { PricingPage } from "./pages/admin/pricing_page";
import { AirportsPage } from "./pages/admin/airports_page";
import { CustomersPage } from "./pages/admin/customers_page";
import { DashboardPage } from "./pages/admin/dashboard_page";
import { FlightTicketsPage } from "./pages/admin/flight_tickets_page";
import { TicketSearchPage } from "./pages/admin/ticket_search_page";
import { HomePage } from "./pages/home_page";
import { LoginPage } from "./pages/login_page";
import { NotFoundPage } from "./pages/not_found_page";
import { PasswordResetPage } from "./pages/password_reset_page";
import { ProfilePage } from "./pages/profile_page";
import { SignupPage } from "./pages/signup_page";
import { RequireAdmin } from "./routes/require_admin";
import { RequireAuth } from "./routes/require_auth";
import { AuthProvider } from "./state/auth_context";
import { BookingDraftProvider } from "./state/booking_draft";
import { BookingDetailPage } from "./pages/booking_detail_page";
import { BookingPage } from "./pages/booking_page";
import { BookingsPage } from "./pages/bookings_page";
import { NotificationsPage } from "./pages/notifications_page";
import { SeatSelectionPage } from "./pages/seat_selection_page";
import { ThemeProvider } from "./state/theme_context";

/** the old search address now lives on the home page, so old links keep working. */
function SearchRedirect() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: "/", search }} replace />;
}

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <BookingDraftProvider>
            <BrowserRouter>
              <Routes>
                <Route element={<MainLayout />}>
                  <Route index element={<HomePage />} />
                  <Route path="login" element={<LoginPage />} />
                  <Route path="signup" element={<SignupPage />} />
                  <Route path="password_reset" element={<PasswordResetPage />} />
                  <Route element={<RequireAuth />}>
                    <Route path="profile" element={<ProfilePage />} />
                    <Route path="search" element={<SearchRedirect />} />
                    <Route path="booking" element={<BookingPage />} />
                    <Route path="bookings" element={<BookingsPage />} />
                    <Route path="notifications" element={<NotificationsPage />} />
                    <Route path="bookings/:id" element={<BookingDetailPage />} />
                    <Route path="flights/:id/seats" element={<SeatSelectionPage />} />
                    <Route element={<RequireAdmin />}>
                      <Route path="admin" element={<AdminLayout />}>
                        <Route index element={<Navigate to="dashboard" replace />} />
                        <Route path="dashboard" element={<DashboardPage />} />
                        <Route path="airports" element={<AirportsPage />} />
                        <Route path="aircraft" element={<AircraftPage />} />
                        <Route path="flights" element={<FlightsPage />} />
                        <Route path="pricing" element={<PricingPage />} />
                        <Route path="flights/:id/tickets" element={<FlightTicketsPage />} />
                        <Route path="tickets" element={<TicketSearchPage />} />
                        <Route path="customers" element={<CustomersPage />} />
                      </Route>
                    </Route>
                  </Route>
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </BrowserRouter>
            </BookingDraftProvider>
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
