import { useState } from "react";
import { traceUrl } from "../api";

export function TraceLink({ traceId, compact = false }: { traceId: string; compact?: boolean }) {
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
