import { NavLink, Outlet } from "react-router-dom";

// each admin screen adds its link here.
export const ADMIN_NAV = [
  { to: "/admin/dashboard", label: "Dashboard" },
  { to: "/admin/airports", label: "Airports" },
  { to: "/admin/aircraft", label: "Aircraft" },
  { to: "/admin/flights", label: "Flights" },
  { to: "/admin/pricing", label: "Taxes and Promos" },
  { to: "/admin/tickets", label: "Find Tickets" },
  { to: "/admin/customers", label: "Customers" },
];

export function AdminLayout() {
  return (
    <div className="stack">
      <nav className="admin_nav" aria-label="Admin">
        {ADMIN_NAV.map((item) => (
          <NavLink key={item.to} to={item.to}>
            {item.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
