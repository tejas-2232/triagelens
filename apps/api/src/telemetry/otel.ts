import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { ExpressInstrumentation, ExpressLayerType } from "@opentelemetry/instrumentation-express";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { PgInstrumentation } from "@opentelemetry/instrumentation-pg";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";

const untracedPaths = new Set(["/healthz", "/metrics"]);

let sdk: NodeSDK | undefined;

/**
 * Starts tracing. Exporter endpoint and sampling come from the standard
 * OTEL_* environment variables (OTEL_EXPORTER_OTLP_ENDPOINT, etc.).
 */
export function startTelemetry(
  serviceName = process.env.OTEL_SERVICE_NAME ?? "triagelens-api",
): void {
  if (sdk || process.env.OTEL_SDK_DISABLED === "true") return;
  sdk = new NodeSDK({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: serviceName }),
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) => untracedPaths.has(req.url?.split("?")[0] ?? ""),
      }),
      new ExpressInstrumentation({ ignoreLayersType: [ExpressLayerType.MIDDLEWARE] }),
      // Skip queries outside a request (pool setup, migrations at boot).
      new PgInstrumentation({ requireParentSpan: true }),
    ],
  });
  sdk.start();
}

export async function shutdownTelemetry(): Promise<void> {
  await sdk?.shutdown();
}
