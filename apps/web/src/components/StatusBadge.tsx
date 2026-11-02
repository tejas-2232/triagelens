import type { TicketStatus } from "../api";

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <span className={`badge badge-${status}`}>{status}</span>;
}
