import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, type EvalRun, type PromptInfo } from "../api";
import { RunStatusBadge, ScoreValue } from "../components/evals";

const datasets = ["triage", "holdout"];
const datasetLabels: Record<string, string> = { triage: "golden", holdout: "held-out" };
const columns = ["overall", "category_match", "priority_match", "citation_present"] as const;
const columnLabels: Record<(typeof columns)[number], string> = {
  overall: "Overall",
  category_match: "Category",
  priority_match: "Priority",
  citation_present: "Citation",
};

export function EvalRuns() {
  const [searchParams, setSearchParams] = useSearchParams();
  const dataset = searchParams.get("dataset") ?? "";
  const promptVersion = searchParams.get("promptVersion") ?? "";
  const navigate = useNavigate();

  const [runs, setRuns] = useState<EvalRun[]>();
  const [prompts, setPrompts] = useState<PromptInfo[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api.listPrompts().then((p) => setPrompts(p.items), () => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(undefined);
    api.listEvalRuns({ dataset, promptVersion, limit: 100 }).then(
      (r) => !cancelled && setRuns(r.items),
      (err) => !cancelled && setError(err.message),
    );
    return () => {
      cancelled = true;
    };
  }, [dataset, promptVersion]);

  function setFilter(key: string, value: string) {
    const params = new URLSearchParams(searchParams);
    if (value) params.set(key, value);
    else params.delete(key);
    setSearchParams(params);
  }

  function toggle(id: string) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(-2)));
  }

  function compare() {
    // Older run is the baseline, newer is the change being evaluated.
    const [base, head] = [...selected].sort((a, b) => {
      const at = (id: string) => runs?.find((r) => r.id === id)?.startedAt ?? "";
      return at(a).localeCompare(at(b));
    });
    navigate(`/evals/compare?base=${base}&head=${head}`);
  }

  return (
    <section>
      <div className="page-header">
        <h1>Eval runs</h1>
        <button onClick={compare} disabled={selected.length !== 2}>
          Compare {selected.length === 2 ? "selected" : `(${selected.length}/2)`}
        </button>
      </div>
      <p className="muted small">
        Each run scores one prompt version against a labeled dataset. Start one with{" "}
        <code>npm run eval -- --prompt v2</code> (golden) or <code>npm run eval:holdout -- --prompt v2</code>{" "}
        (held-out). Tick two runs to compare them.
      </p>

      <div className="filters">
        <label>
          Dataset
          <select value={dataset} onChange={(e) => setFilter("dataset", e.target.value)}>
            <option value="">all</option>
            {datasets.map((d) => (
              <option key={d} value={d}>
                {datasetLabels[d]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Prompt
          <select value={promptVersion} onChange={(e) => setFilter("promptVersion", e.target.value)}>
            <option value="">all</option>
            {prompts.map((p) => (
              <option key={p.version}>{p.version}</option>
            ))}
          </select>
        </label>
        {runs && <span className="muted">{runs.length} runs</span>}
      </div>

      {error && <p className="error">{error}</p>}
      {!runs && !error && <p className="muted">Loading…</p>}
      {runs?.length === 0 && <p className="muted">No eval runs yet.</p>}
      {runs && runs.length > 0 && (
        <table className="tickets runs">
          <thead>
            <tr>
              <th aria-label="Select" />
              <th>Started</th>
              <th>Prompt</th>
              <th>Dataset</th>
              {columns.map((c) => (
                <th key={c}>{columnLabels[c]}</th>
              ))}
              <th>Cases</th>
              <th>p95</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id} className={selected.includes(r.id) ? "selected" : undefined}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select run ${r.id}`}
                    checked={selected.includes(r.id)}
                    onChange={() => toggle(r.id)}
                  />
                </td>
                <td>
                  <Link to={`/evals/runs/${r.id}`}>
                    {new Date(r.startedAt).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Link>
                </td>
                <td>{r.promptVersion}</td>
                <td>{datasetLabels[r.datasetName] ?? r.datasetName}</td>
                {columns.map((c) => (
                  <td key={c}>
                    <ScoreValue value={r.scores[c]} />
                  </td>
                ))}
                <td>
                  {r.status === "completed" ? `${r.passedCases}/${r.caseCount}` : `—/${r.caseCount}`}
                </td>
                <td>{r.latencyP95Ms !== null ? `${r.latencyP95Ms} ms` : "—"}</td>
                <td>
                  <RunStatusBadge status={r.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
