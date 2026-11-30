import type { CaseChange, EvalResult, EvalRun } from "../api";
import { TraceLink } from "./TraceLink";

export const scorerLabels: Record<string, string> = {
  schema_valid: "Schema",
  category_match: "Category",
  priority_match: "Priority",
  citation_present: "Citation",
  latency_budget: "Latency",
  overall: "Overall",
};

const scorerOrder = Object.keys(scorerLabels);

/** Known scorers in a fixed order, then any others, with "overall" last. */
export function orderedScorers(scores: Record<string, number>): string[] {
  const rank = (s: string) => (scorerOrder.includes(s) ? scorerOrder.indexOf(s) : scorerOrder.length - 1.5);
  return Object.keys(scores).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

export function ScoreValue({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="muted">—</span>;
  const level = value >= 0.8 ? "good" : value >= 0.5 ? "ok" : "bad";
  return <span className={`score score-${level}`}>{pct(value)}</span>;
}

export function DeltaValue({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="muted">—</span>;
  if (delta === 0) return <span className="muted">±0</span>;
  const points = (delta * 100).toFixed(1);
  return (
    <span className={delta > 0 ? "delta-up" : "delta-down"}>
      {delta > 0 ? "+" : ""}
      {points} pts
    </span>
  );
}

export function RunStatusBadge({ status }: { status: EvalRun["status"] }) {
  return <span className={`badge badge-run-${status}`}>{status}</span>;
}

export function PassBadge({ passed }: { passed: boolean }) {
  return passed ? <span className="badge badge-pass">pass</span> : <span className="badge badge-fail">fail</span>;
}

export const changeLabels: Record<CaseChange, string> = {
  regressed: "regressed",
  fixed: "fixed",
  still_failing: "still failing",
  added: "added",
  removed: "removed",
  still_passing: "still passing",
};

export function ChangeBadge({ change }: { change: CaseChange }) {
  return <span className={`badge badge-change-${change}`}>{changeLabels[change]}</span>;
}

export function runLabel(run: EvalRun): string {
  return `${run.promptVersion} on ${run.datasetName} · ${new Date(run.startedAt).toLocaleString()}`;
}

/** Category and priority the model returned, with mismatches highlighted. */
export function ActualLabels({ result }: { result: EvalResult }) {
  if (!result.output) {
    return <span className={`badge badge-triage-${result.status}`}>{result.status.replace("_", " ")}</span>;
  }
  const { category, priority } = result.output;
  return (
    <span className="labels">
      <span className={category === result.expected.category ? "" : "mismatch"}>{category}</span>
      {" / "}
      <span className={priority === result.expected.priority ? "" : "mismatch"}>{priority}</span>
    </span>
  );
}

export function ExpectedLabels({ expected }: { expected: EvalResult["expected"] }) {
  return (
    <span className="labels">
      {expected.category} / {expected.priority}
    </span>
  );
}

export function failedScores(result: EvalResult) {
  return result.scores.filter((s) => s.status === "fail");
}

/** Full detail for one case: the ticket, what the model said, and why it failed. */
export function CaseDetail({ result }: { result: EvalResult }) {
  const failures = failedScores(result);
  return (
    <div className="case-detail">
      <h3>Ticket</h3>
      <p>
        <strong>{result.subject}</strong>
      </p>
      <p className="ticket-body">{result.body}</p>

      <h3>Expected</h3>
      <p>
        <ExpectedLabels expected={result.expected} /> · citation{" "}
        {result.expected.citation ? <code>{result.expected.citation}</code> : <span className="muted">none expected</span>}
      </p>

      <h3>Scores</h3>
      <ul className="score-list">
        {result.scores.map((s) => (
          <li key={s.scorer} className={`score-item score-item-${s.status}`}>
            <span className="score-item-name">{scorerLabels[s.scorer] ?? s.scorer}</span> {s.status}
            {s.detail && s.status !== "pass" && <span className="muted"> — {s.detail}</span>}
          </li>
        ))}
      </ul>

      <h3>Model output</h3>
      {result.output ? (
        <>
          <p>
            <ActualLabels result={result} /> · cited{" "}
            {result.output.citations.length ? (
              result.output.citations.map((c) => (
                <code key={c} className={c === result.expected.citation ? "" : "mismatch"}>
                  {c}
                </code>
              ))
            ) : (
              <span className="muted">nothing</span>
            )}
          </p>
          <p>{result.output.summary}</p>
          <p className="ticket-body muted">{result.output.suggestedReply}</p>
        </>
      ) : (
        <p className="error">{result.error}</p>
      )}
      <p className="muted small">
        {result.latencyMs} ms · {result.usage.inputTokens + result.usage.outputTokens} tokens
        {failures.length > 0 && ` · ${failures.length} failed check${failures.length > 1 ? "s" : ""}`}
        {result.traceId && (
          <>
            {" · "}
            <TraceLink traceId={result.traceId} />
          </>
        )}
      </p>
    </div>
  );
}
