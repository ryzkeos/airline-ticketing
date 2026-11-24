import { NavLink, Outlet } from "react-router-dom";

// each admin screen adds its link here.
export const ADMIN_NAV = [
  { to: "/admin/airports", label: "airports" },
  { to: "/admin/aircraft", label: "aircraft" },
  { to: "/admin/flights", label: "flights" },
  { to: "/admin/pricing", label: "taxes and promos" },
];

export function AdminLayout() {
  return (
    <div className="stack">
      <nav className="admin_nav" aria-label="admin">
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
