import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api, type EvalResult, type EvalRun } from "../api";
import {
  ActualLabels,
  CaseDetail,
  ExpectedLabels,
  PassBadge,
  RunStatusBadge,
  ScoreValue,
  failedScores,
  orderedScorers,
  runLabel,
  scorerLabels,
} from "../components/evals";
import { TraceLink } from "../components/TraceLink";

export function EvalRunDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const show = searchParams.get("show") === "all" ? "all" : "failing";
  const category = searchParams.get("category") ?? "";
  const scorer = searchParams.get("scorer") ?? "";

  const [data, setData] = useState<{ run: EvalRun; results: EvalResult[] }>();
  const [otherRuns, setOtherRuns] = useState<EvalRun[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    setError(undefined);
    api.getEvalRun(id).then(
      async (d) => {
        if (cancelled) return;
        setData(d);
        const others = await api.listEvalRuns({ dataset: d.run.datasetName, limit: 50 });
        if (!cancelled) setOtherRuns(others.items.filter((r) => r.id !== id && r.status === "completed"));
      },
      (err) => !cancelled && setError(err.message),
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const byCategory = useMemo(() => {
    const counts = new Map<string, { cases: number; passed: number }>();
    for (const r of data?.results ?? []) {
      const c = counts.get(r.expected.category) ?? { cases: 0, passed: 0 };
      c.cases++;
      if (r.passed) c.passed++;
      counts.set(r.expected.category, c);
    }
    return [...counts];
  }, [data]);

  const visible = useMemo(
    () =>
      (data?.results ?? []).filter(
        (r) =>
          (show === "all" || !r.passed) &&
          (!category || r.expected.category === category) &&
          (!scorer || failedScores(r).some((s) => s.scorer === scorer)),
      ),
    [data, show, category, scorer],
  );

  function setFilter(key: string, value: string) {
    const params = new URLSearchParams(searchParams);
    if (value) params.set(key, value);
    else params.delete(key);
    setSearchParams(params, { replace: true });
  }

  function toggle(caseId: string) {
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(caseId)) next.delete(caseId);
      else next.add(caseId);
      return next;
    });
  }

  if (error) {
    return (
      <section>
        <Link to="/evals">← Eval runs</Link>
        <p className="error">{error}</p>
      </section>
    );
  }
  if (!data) return <p className="muted">Loading…</p>;

  const { run, results } = data;
  const scorers = orderedScorers(run.scores);

  return (
    <section>
      <Link to="/evals">← Eval runs</Link>
      <div className="page-header">
        <h1>
          Prompt {run.promptVersion} on {run.datasetName}
        </h1>
        {otherRuns.length > 0 && (
          <select
            aria-label="Compare with another run"
            value=""
            onChange={(e) => e.target.value && navigate(`/evals/compare?base=${e.target.value}&head=${run.id}`)}
          >
            <option value="">Compare against…</option>
            {otherRuns.map((r) => (
              <option key={r.id} value={r.id}>
                {runLabel(r)}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="muted small">
        <RunStatusBadge status={run.status} /> {run.provider}/{run.model} · {run.dataset} ·{" "}
        {new Date(run.startedAt).toLocaleString()}
        {run.gitSha && ` · ${run.gitSha.slice(0, 7)}`} · p50 {run.latencyP50Ms ?? "—"} ms, p95{" "}
        {run.latencyP95Ms ?? "—"} ms · {run.usage.inputTokens + run.usage.outputTokens} tokens · $
        {run.costUsd.toFixed(6)}
      </p>
      {run.error && <p className="error">{run.error}</p>}

      <div className="score-cards">
        {scorers.map((s) => (
          <div key={s} className={`score-card${s === "overall" ? " score-card-overall" : ""}`}>
            <div className="muted small">{scorerLabels[s] ?? s}</div>
            <ScoreValue value={run.scores[s]} />
          </div>
        ))}
        <div className="score-card">
          <div className="muted small">Cases passed</div>
          <strong>
            {run.passedCases}/{run.caseCount}
          </strong>
        </div>
      </div>

      <div className="category-strip">
        {byCategory.map(([c, { cases, passed }]) => (
          <button
            key={c}
            type="button"
            className={`secondary chip${category === c ? " chip-active" : ""}`}
            onClick={() => setFilter("category", category === c ? "" : c)}
          >
            {c} {passed}/{cases}
          </button>
        ))}
      </div>

      <div className="filters">
        <label>
          Show
          <select value={show} onChange={(e) => setFilter("show", e.target.value === "all" ? "all" : "")}>
            <option value="failing">failing cases</option>
            <option value="all">all cases</option>
          </select>
        </label>
        <label>
          Failed check
          <select value={scorer} onChange={(e) => setFilter("scorer", e.target.value)}>
            <option value="">any</option>
            {scorers
              .filter((s) => s !== "overall")
              .map((s) => (
                <option key={s} value={s}>
                  {scorerLabels[s] ?? s}
                </option>
              ))}
          </select>
        </label>
        <span className="muted">
          {visible.length} of {results.length} cases
        </span>
      </div>

      {visible.length === 0 ? (
        <p className="muted">No cases match these filters.</p>
      ) : (
        <table className="tickets cases">
          <thead>
            <tr>
              <th>Case</th>
              <th>Subject</th>
              <th>Expected</th>
              <th>Got</th>
              <th>Failed checks</th>
              <th>Result</th>
              <th>Trace</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <Fragment key={r.caseId}>
                <tr className="case-row" onClick={() => toggle(r.caseId)}>
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      aria-expanded={expanded.has(r.caseId)}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(r.caseId);
                      }}
                    >
                      {expanded.has(r.caseId) ? "▾" : "▸"} {r.caseId}
                    </button>
                  </td>
                  <td>{r.subject}</td>
                  <td>
                    <ExpectedLabels expected={r.expected} />
                  </td>
                  <td>
                    <ActualLabels result={r} />
                  </td>
                  <td className="small">
                    {failedScores(r)
                      .map((s) => scorerLabels[s.scorer] ?? s.scorer)
                      .join(", ") || <span className="muted">—</span>}
                  </td>
                  <td>
                    <PassBadge passed={r.passed} />
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {r.traceId ? <TraceLink traceId={r.traceId} compact /> : <span className="muted">—</span>}
                  </td>
                </tr>
                {expanded.has(r.caseId) && (
                  <tr className="case-expanded">
                    <td colSpan={7}>
                      <CaseDetail result={r} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
