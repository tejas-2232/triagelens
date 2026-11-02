import { useState, type FormEvent } from "react";
import { ApiError, ticketStatuses, type TicketInput } from "../api";

const emptyTicket: TicketInput = { subject: "", body: "", customerEmail: "", status: "open" };

interface Props {
  initial?: TicketInput;
  submitLabel: string;
  onSubmit: (input: TicketInput) => Promise<void>;
  onCancel?: () => void;
}

export function TicketForm({ initial = emptyTicket, submitLabel, onSubmit, onCancel }: Props) {
  const [values, setValues] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof TicketInput>(key: K, value: TicketInput[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    setFieldErrors({});
    try {
      await onSubmit(values);
    } catch (err) {
      if (err instanceof ApiError && err.issues.length) setFieldErrors(err.fieldErrors());
      else setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="ticket-form" onSubmit={handleSubmit}>
      <label>
        Subject
        <input value={values.subject} onChange={(e) => set("subject", e.target.value)} required />
        {fieldErrors.subject && <span className="field-error">{fieldErrors.subject}</span>}
      </label>
      <label>
        Customer email
        <input
          type="email"
          value={values.customerEmail}
          onChange={(e) => set("customerEmail", e.target.value)}
          required
        />
        {fieldErrors.customerEmail && (
          <span className="field-error">{fieldErrors.customerEmail}</span>
        )}
      </label>
      <label>
        Status
        <select
          value={values.status}
          onChange={(e) => set("status", e.target.value as TicketInput["status"])}
        >
          {ticketStatuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <label>
        Message
        <textarea
          rows={5}
          value={values.body}
          onChange={(e) => set("body", e.target.value)}
          required
        />
        {fieldErrors.body && <span className="field-error">{fieldErrors.body}</span>}
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button type="submit" disabled={saving}>
          {saving ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
