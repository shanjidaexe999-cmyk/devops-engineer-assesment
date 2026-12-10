const express = require("express");
const client = require("@prometheus-io/client");

const app = express();

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const SHUTDOWN_TIMEOUT_MS =
  Number(process.env.SHUTDOWN_TIMEOUT_MS) || 10000;

const register = new client.Registry();

client.collectDefaultMetrics({ register });

const requestCounter = new client.Counter({
  name: "app_http_requests_total",
  help: "Total HTTP requests",
  labelNames: ["method", "route", "status_code"],
  registers: [register]
});

const errorCounter = new client.Counter({
  name: "app_http_errors_total",
  help: "Total HTTP error responses",
  labelNames: ["method", "route", "status_code"],
  registers: [register]
});

const requestDuration = new client.Histogram({
  name: "app_http_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route", "status_code"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register]
});

const appUp = new client.Gauge({
  name: "app_up",
  help: "Application running status",
  registers: [register]
});

appUp.set(1);

app.use((req, res, next) => {
  const start = process.hrtime.bigint();

  res.on("finish", () => {
    const duration =
      Number(process.hrtime.bigint() - start) / 1e9;

    const route = req.route?.path || "unmatched";
    const labels = {
      method: req.method,
      route,
      status_code: String(res.statusCode)
    };

    requestCounter.inc(labels);
    requestDuration.observe(labels, duration);

    if (res.statusCode >= 400) {
      errorCounter.inc(labels);
    }

    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      level: res.statusCode >= 500 ? "error" :
        res.statusCode >= 400 ? "warn" : "info",
      message: "HTTP request completed",
      method: req.method,
      route,
      statusCode: res.statusCode,
      durationSeconds: duration
    }));
  });

  next();
});

app.get("/", (req, res) => {
  res.json({
    message: "Hello from DevOps Assessment Project!",
    status: "Running"
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "healthy"
  });
});

app.get("/metrics", async (req, res, next) => {
  try {
    res.set("Content-Type", register.contentType);
    res.end(await register.metrics());
  } catch (error) {
    next(error);
  }
});

let server;

if (require.main === module) {
  server = app.listen(PORT, HOST, () => {
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "info",
      message: "Server started",
      host: HOST,
      port: PORT
    }));
  });

  const shutdown = (signal) => {
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "info",
      message: "Graceful shutdown started",
      signal
    }));

    const timeout = setTimeout(() => {
      console.error("Graceful shutdown timed out");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);

    timeout.unref();

    server.close(() => {
      clearTimeout(timeout);
      console.log(JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "info",
        message: "Server closed successfully"
      }));
      process.exit(0);
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = app;
