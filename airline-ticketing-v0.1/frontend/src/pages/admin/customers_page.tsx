import { useState } from "react";
import { Icon } from "../../components/common/icon";
import { Modal } from "../../components/common/modal";
import { Button, IconButton } from "../../components/common/button";
import { SkeletonLines } from "../../components/common/skeleton";
import { EmptyState, ErrorState } from "../../components/common/state_blocks";
import { TableWrapper } from "../../components/common/table_wrapper";
import { TextField } from "../../components/common/text_field";
import { EXPORT_LINKS, admin_service } from "../../services/admin_service";
import { use_async_data } from "../../shared/hooks/use_async_data";
import { use_debounced_value } from "../../shared/hooks/use_debounced_value";
import { format_date, format_money, title_case } from "../../shared/utils/format_utils";

function CustomerModal({ id, onClose }: { id: number; onClose: () => void }) {
  const { status, data, error, reload } = use_async_data(() => admin_service.customers.get(id), [id]);
  return (
    <Modal open title={data ? `${data.first_name} ${data.last_name}` : "Customer"} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      {!data && status === "loading" ? <SkeletonLines lines={4} label="Loading Customer" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load This Customer"} on_retry={reload} /> : null}
      {data ? (
        <div className="stack">
          <p className="muted">{data.email}, {data.phone}</p>
          <p className="muted">{data.address}</p>
          <h3>Bookings</h3>
          {data.bookings.length === 0 ? <p className="muted">No Bookings Yet.</p> : (
            <ul className="plain_list">
              {data.bookings.map((booking) => (
                <li key={booking.id}>
                  <strong>{booking.pnr}</strong>, {title_case(booking.trip_type)}, {format_money(booking.total)}{" "}
                  <span className="status_badge">{title_case(booking.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

export function CustomersPage() {
  const [search, set_search] = useState("");
  const [page, set_page] = useState(1);
  const [open_id, set_open_id] = useState<number | null>(null);
  const q = use_debounced_value(search.trim(), 300);
  const { status, data, error, reload } = use_async_data(() => admin_service.customers.list(q, page), [q, page]);
  const pages = data ? Math.max(1, Math.ceil(data.meta.total / data.meta.page_size)) : 1;

  return (
    <div className="stack">
      <div className="page_header">
        <h1>Customers</h1>
        <a className="btn btn_secondary" href={EXPORT_LINKS.customers} download>Export CSV</a>
      </div>
      <TextField label="Search by Name or Email" value={search} onChange={(event) => { set_search(event.target.value); set_page(1); }} />

      {!data && status === "loading" ? <SkeletonLines lines={5} label="Loading Customers" /> : null}
      {!data && status === "error" ? <ErrorState message={error?.message ?? "Could Not Load Customers"} on_retry={reload} /> : null}
      {data && data.data.length === 0 ? <EmptyState title="No Customers Found" description={q ? "Try Another Name or Email." : "Customers Appear Here After They Sign Up."} /> : null}
      {data && data.data.length > 0 ? (
        <>
          <TableWrapper label="Customers">
            <table>
              <thead>
                <tr><th>Name</th><th>Email</th><th>Phone</th><th>Joined</th><th className="numeric">Bookings</th><th className="numeric">Net Spent</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {data.data.map((customer) => (
                  <tr key={customer.id}>
                    <td>{customer.first_name} {customer.last_name}</td>
                    <td className="truncate" title={customer.email}>{customer.email}</td>
                    <td>{customer.phone}</td>
                    <td>{format_date(customer.created_at)}</td>
                    <td className="numeric">{customer.booking_count}</td>
                    <td className="numeric">{format_money(customer.net_spent)}</td>
                    <td>
                      <IconButton label={`View ${customer.first_name} ${customer.last_name}`} onClick={() => set_open_id(customer.id)}><Icon name="eye" size={18} /></IconButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrapper>
          <nav className="pager" aria-label="Pages">
            <Button variant="secondary" disabled={page <= 1} onClick={() => set_page(page - 1)}>Previous</Button>
            <span>Page {page} of {pages}</span>
            <Button variant="secondary" disabled={page >= pages} onClick={() => set_page(page + 1)}>Next</Button>
          </nav>
        </>
      ) : null}
      {open_id !== null ? <CustomerModal id={open_id} onClose={() => set_open_id(null)} /> : null}
    </div>
  );
}
