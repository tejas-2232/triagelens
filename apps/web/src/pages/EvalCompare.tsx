import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, type CaseChange, type EvalComparison, type EvalResult } from "../api";
import {
  ActualLabels,
  CaseDetail,
  ChangeBadge,
  DeltaValue,
  ExpectedLabels,
  PassBadge,
  ScoreValue,
  changeLabels,
  runLabel,
  scorerLabels,
} from "../components/evals";
import { TraceLink } from "../components/TraceLink";

const changedKinds: CaseChange[] = ["regressed", "fixed", "added", "removed"];

function Side({ result }: { result: EvalResult | null }) {
  if (!result) return <span className="muted">not in run</span>;
  return (
    <span className="compare-side">
      <PassBadge passed={result.passed} /> <ActualLabels result={result} />
      {result.traceId && <TraceLink traceId={result.traceId} compact />}
    </span>
  );
}

export function EvalCompare() {
  const [searchParams, setSearchParams] = useSearchParams();
  const base = searchParams.get("base") ?? "";
  const head = searchParams.get("head") ?? "";
  const filter = searchParams.get("show") ?? "changed";

  const [data, setData] = useState<EvalComparison>();
  const [expanded, setExpanded] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    setData(undefined);
    setError(undefined);
    if (!base || !head) {
      setError("Pick two runs to compare from the eval runs page.");
      return;
    }
    api.compareEvalRuns(base, head).then(
      (d) => !cancelled && setData(d),
      (err) => !cancelled && setError(err.message),
    );
    return () => {
      cancelled = true;
    };
  }, [base, head]);

  const visible = useMemo(() => {
    const cases = data?.cases ?? [];
    if (filter === "all") return cases;
    if (filter === "changed") return cases.filter((c) => changedKinds.includes(c.change));
    return cases.filter((c) => c.change === filter);
  }, [data, filter]);

  function setShow(value: string) {
    const params = new URLSearchParams(searchParams);
    if (value === "changed") params.delete("show");
    else params.set("show", value);
    setSearchParams(params, { replace: true });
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

  const counts = data.counts;
  return (
    <section>
      <Link to="/evals">← Eval runs</Link>
      <div className="page-header">
        <h1>
          {data.base.promptVersion} → {data.head.promptVersion}
        </h1>
        <Link to={`/evals/compare?base=${head}&head=${base}`}>Swap sides</Link>
      </div>
      <p className="muted small">
        Base: <Link to={`/evals/runs/${data.base.id}`}>{runLabel(data.base)}</Link>
        <br />
        Head: <Link to={`/evals/runs/${data.head.id}`}>{runLabel(data.head)}</Link>
      </p>
      {!data.sameDataset && (
        <p className="warning">
          These runs used different dataset contents ({data.base.datasetName} vs {data.head.datasetName}), so
          scores are not like-for-like. Cases are matched by id.
        </p>
      )}

      <div className="compare-grid">
        <table className="tickets">
          <thead>
            <tr>
              <th>Check</th>
              <th>{data.base.promptVersion} (base)</th>
              <th>{data.head.promptVersion} (head)</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {data.scores.map((s) => (
              <tr key={s.scorer} className={s.scorer === "overall" ? "row-strong" : undefined}>
                <td>{scorerLabels[s.scorer] ?? s.scorer}</td>
                <td>
                  <ScoreValue value={s.base} />
                </td>
                <td>
                  <ScoreValue value={s.head} />
                </td>
                <td>
                  <DeltaValue delta={s.delta} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="change-summary">
          {(["regressed", "fixed", "still_failing", "still_passing", "added", "removed"] as const)
            .filter((c) => counts[c] > 0 || c === "regressed" || c === "fixed")
            .map((c) => (
              <button
                key={c}
                type="button"
                className={`secondary chip${filter === c ? " chip-active" : ""}`}
                onClick={() => setShow(filter === c ? "changed" : c)}
              >
                <ChangeBadge change={c} /> {counts[c]}
              </button>
            ))}
        </div>
      </div>

      <div className="filters">
        <label>
          Show
          <select value={filter} onChange={(e) => setShow(e.target.value)}>
            <option value="changed">changed cases</option>
            <option value="all">all cases</option>
            {Object.entries(changeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                only {label}
              </option>
            ))}
          </select>
        </label>
        <span className="muted">
          {visible.length} of {data.cases.length} cases
        </span>
      </div>

      {visible.length === 0 ? (
        <p className="muted">
          {filter === "changed" ? "No case changed between these runs." : "No cases match this filter."}
        </p>
      ) : (
        <table className="tickets cases">
          <thead>
            <tr>
              <th>Case</th>
              <th>Subject</th>
              <th>Expected</th>
              <th>{data.base.promptVersion} (base)</th>
              <th>{data.head.promptVersion} (head)</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((c) => (
              <Fragment key={c.caseId}>
                <tr className="case-row" onClick={() => setExpanded((e) => (e === c.caseId ? undefined : c.caseId))}>
                  <td>
                    <button type="button" className="link-button" aria-expanded={expanded === c.caseId}>
                      {expanded === c.caseId ? "▾" : "▸"} {c.caseId}
                    </button>
                  </td>
                  <td>{c.subject}</td>
                  <td>
                    <ExpectedLabels expected={c.expected} />
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <Side result={c.base} />
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <Side result={c.head} />
                  </td>
                  <td>
                    <ChangeBadge change={c.change} />
                  </td>
                </tr>
                {expanded === c.caseId && (
                  <tr className="case-expanded">
                    <td colSpan={6}>
                      <div className="compare-detail">
                        <div>
                          <h3 className="compare-detail-title">Base · {data.base.promptVersion}</h3>
                          {c.base ? <CaseDetail result={c.base} /> : <p className="muted">Not in this run.</p>}
                        </div>
                        <div>
                          <h3 className="compare-detail-title">Head · {data.head.promptVersion}</h3>
                          {c.head ? <CaseDetail result={c.head} /> : <p className="muted">Not in this run.</p>}
                        </div>
                      </div>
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
