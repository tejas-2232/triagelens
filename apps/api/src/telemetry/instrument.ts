// Loaded with `node --import` so instrumentation hooks are in place before the
// app's ES module graph (express, pg) is loaded.
import { register } from "import-in-the-middle/register-hooks.mjs";

register({ include: ["express", "pg"] });

const { startTelemetry } = await import("./otel.js");
startTelemetry();
