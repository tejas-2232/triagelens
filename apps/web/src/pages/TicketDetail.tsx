import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ApiError, type Ticket } from "../api";
import { StatusBadge } from "../components/StatusBadge";
import { TicketForm } from "../components/TicketForm";
import { TriagePanel } from "../components/TriagePanel";

export function TicketDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [ticket, setTicket] = useState<Ticket>();
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setTicket(undefined);
    setError(undefined);
    api.getTicket(id).then(
      (t) => !cancelled && setTicket(t),
      (err) =>
        !cancelled &&
        setError(err instanceof ApiError && err.status === 404 ? "Ticket not found" : err.message),
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function handleDelete() {
    if (!confirm("Delete this ticket?")) return;
    try {
      await api.deleteTicket(id);
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete ticket");
    }
  }

  return (
    <section>
      <p>
        <Link to="/">← All tickets</Link>
      </p>
      {error && <p className="error">{error}</p>}
      {!ticket && !error && <p className="muted">Loading…</p>}
      {ticket && !editing && (
        <div className="card">
          <div className="page-header">
            <h1>{ticket.subject}</h1>
            <StatusBadge status={ticket.status} />
          </div>
          <p className="muted">
            {ticket.customerEmail} · opened {new Date(ticket.createdAt).toLocaleString()} · updated{" "}
            {new Date(ticket.updatedAt).toLocaleString()}
          </p>
          <p className="ticket-body">{ticket.body}</p>
          <div className="actions">
            <button onClick={() => setEditing(true)}>Edit</button>
            <button className="danger" onClick={handleDelete}>
              Delete
            </button>
          </div>
        </div>
      )}
      {ticket && editing && (
        <div className="card">
          <TicketForm
            initial={ticket}
            submitLabel="Save changes"
            onSubmit={async ({ subject, body, customerEmail, status }) => {
              setTicket(await api.updateTicket(id, { subject, body, customerEmail, status }));
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        </div>
      )}
      {ticket && <TriagePanel ticketId={ticket.id} />}
    </section>
  );
}
