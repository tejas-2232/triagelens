import { useEffect, useState } from "react";
import { api, traceUrl, type PromptInfo, type Triage } from "../api";

const statusLabels: Record<Triage["status"], string> = {
  succeeded: "succeeded",
  invalid_output: "invalid output",
  provider_error: "provider error",
};

export function TriagePanel({ ticketId }: { ticketId: string }) {
  const [prompts, setPrompts] = useState<PromptInfo[]>([]);
  const [promptVersion, setPromptVersion] = useState("");
  const [history, setHistory] = useState<Triage[]>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.listPrompts(), api.listTriages(ticketId)]).then(
      ([p, t]) => {
        if (cancelled) return;
        setPrompts(p.items);
        setPromptVersion((v) => v || p.defaultVersion);
        setHistory(t.items);
      },
      (err) => !cancelled && setError(err.message),
    );
    return () => {
      cancelled = true;
    };
  }, [ticketId]);

  async function run() {
    setRunning(true);
    setError(undefined);
    try {
      const triage = await api.runTriage(ticketId, promptVersion);
      setHistory((h) => [triage, ...(h ?? [])]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Triage failed");
    } finally {
      setRunning(false);
    }
  }

  const latest = history?.[0];
  const description = prompts.find((p) => p.version === promptVersion)?.description;

  return (
    <div className="card">
      <div className="page-header">
        <h2>AI triage</h2>
        <div className="actions">
          <select
            aria-label="Prompt version"
            value={promptVersion}
            onChange={(e) => setPromptVersion(e.target.value)}
          >
            {prompts.map((p) => (
              <option key={p.version} value={p.version}>
                prompt {p.version}
              </option>
            ))}
          </select>
          <button onClick={run} disabled={running || !promptVersion}>
            {running ? "Triaging…" : "Run triage"}
          </button>
        </div>
      </div>
      {description && <p className="muted small">{description}</p>}
      {error && <p className="error">{error}</p>}
      {!history && !error && <p className="muted">Loading…</p>}
      {history?.length === 0 && <p className="muted">Not triaged yet.</p>}
      {latest && <TriageResultView triage={latest} />}
      {history && history.length > 1 && (
        <details className="history">
          <summary>History ({history.length})</summary>
          <table className="tickets">
            <thead>
              <tr>
                <th>When</th>
                <th>Prompt</th>
                <th>Status</th>
                <th>Result</th>
                <th>Latency</th>
                <th>Trace</th>
              </tr>
            </thead>
            <tbody>
              {history.map((t) => (
                <tr key={t.id}>
                  <td>{new Date(t.createdAt).toLocaleString()}</td>
                  <td>{t.promptVersion}</td>
                  <td>
                    <span className={`badge badge-triage-${t.status}`}>{statusLabels[t.status]}</span>
                  </td>
                  <td>{t.result ? `${t.result.category} / ${t.result.priority}` : "—"}</td>
                  <td>{t.latencyMs} ms</td>
                  <td>
                    {t.traceId ? <TraceIdActions traceId={t.traceId} compact /> : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

function TriageResultView({ triage }: { triage: Triage }) {
  const meta = (
    <p className="muted small">
      {triage.provider}/{triage.model} · prompt {triage.promptVersion} · {triage.latencyMs} ms ·{" "}
      {triage.usage.inputTokens + triage.usage.outputTokens} tokens · $
      {triage.costUsd.toFixed(6)} · {new Date(triage.createdAt).toLocaleString()}
      {triage.traceId && (
        <>
          {" · "}
          <TraceIdActions traceId={triage.traceId} />
        </>
      )}
    </p>
  );

  if (!triage.result) {
    return (
      <div className="triage-result failed">
        <p>
          <span className={`badge badge-triage-${triage.status}`}>{statusLabels[triage.status]}</span>{" "}
          {triage.error}
        </p>
        {meta}
      </div>
    );
  }

  const { category, priority, summary, suggestedReply, citations } = triage.result;
  return (
    <div className="triage-result">
      <p>
        <span className={`badge badge-category`}>{category}</span>{" "}
        <span className={`badge badge-${priority}`}>{priority}</span>
      </p>
      <h3>Summary</h3>
      <p>{summary}</p>
      <h3>Suggested reply</h3>
      <p className="ticket-body">{suggestedReply}</p>
      <h3>Citations</h3>
      {citations.length ? (
        <ul>
          {citations.map((c) => (
            <li key={c}>
              <code>{c}</code>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">None</p>
      )}
      {meta}
    </div>
  );
}

function TraceIdActions({ traceId, compact = false }: { traceId: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  async function copyTraceId() {
    try {
      await navigator.clipboard.writeText(traceId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy trace ID:", traceId);
    }
  }

  return (
    <span className="trace-id">
      <a href={traceUrl(traceId)} target="_blank" rel="noreferrer" title={traceId}>
        {compact ? `${traceId.slice(0, 8)}…` : "View trace in Jaeger"}
      </a>
      <button
        type="button"
        className="secondary trace-id-copy"
        onClick={() => void copyTraceId()}
        aria-label="Copy full trace ID"
        title={`Copy: ${traceId}`}
      >
        {copied ? "Copied" : "Copy ID"}
      </button>
    </span>
  );
}
