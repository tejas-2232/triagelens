import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, ticketStatuses, type TicketList, type TicketStatus } from "../api";
import { StatusBadge } from "../components/StatusBadge";
import { TicketForm } from "../components/TicketForm";

const pageSize = 20;

export function Tickets() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = (searchParams.get("status") as TicketStatus | null) ?? undefined;
  const offset = Number(searchParams.get("offset") ?? 0);

  const [data, setData] = useState<TicketList>();
  const [error, setError] = useState<string>();
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(undefined);
      setData(await api.listTickets({ status, limit: pageSize, offset }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tickets");
    }
  }, [status, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  function updateParams(next: { status?: string; offset?: number }) {
    const params = new URLSearchParams();
    const nextStatus = "status" in next ? next.status : status;
    if (nextStatus) params.set("status", nextStatus);
    if (next.offset) params.set("offset", String(next.offset));
    setSearchParams(params);
  }

  return (
    <section>
      <div className="page-header">
        <h1>Tickets</h1>
        <button onClick={() => setCreating((c) => !c)}>{creating ? "Close" : "New ticket"}</button>
      </div>

      {creating && (
        <div className="card">
          <TicketForm
            submitLabel="Create ticket"
            onSubmit={async (input) => {
              await api.createTicket(input);
              setCreating(false);
              await load();
            }}
            onCancel={() => setCreating(false)}
          />
        </div>
      )}

      <div className="filters">
        <label>
          Status
          <select
            value={status ?? ""}
            onChange={(e) => updateParams({ status: e.target.value || undefined })}
          >
            <option value="">all</option>
            {ticketStatuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {data && <span className="muted">{data.total} total</span>}
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && data.items.length === 0 && <p className="muted">No tickets yet.</p>}
      {data && data.items.length > 0 && (
        <table className="tickets">
          <thead>
            <tr>
              <th>Subject</th>
              <th>Customer</th>
              <th>Status</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link to={`/tickets/${t.id}`}>{t.subject}</Link>
                </td>
                <td>{t.customerEmail}</td>
                <td>
                  <StatusBadge status={t.status} />
                </td>
                <td>{new Date(t.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && data.total > pageSize && (
        <div className="pager">
          <button
            className="secondary"
            disabled={offset === 0}
            onClick={() => updateParams({ offset: Math.max(0, offset - pageSize) })}
          >
            Previous
          </button>
          <span className="muted">
            {offset + 1}–{Math.min(offset + pageSize, data.total)} of {data.total}
          </span>
          <button
            className="secondary"
            disabled={offset + pageSize >= data.total}
            onClick={() => updateParams({ offset: offset + pageSize })}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
