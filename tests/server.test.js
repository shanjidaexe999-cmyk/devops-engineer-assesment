const request = require("supertest");
const app = require("../src/server");

describe("DevOps Assessment API Tests", () => {
  test("GET / should return welcome message", async () => {
    const response = await request(app).get("/");

    expect(response.statusCode).toBe(200);
    expect(response.body.message).toBe("Hello from DevOps Assessment Project!");
    expect(response.body.status).toBe("Running");
  });

  test("GET /health should return healthy status", async () => {
    const response = await request(app).get("/health");

    expect(response.statusCode).toBe(200);
    expect(response.body.status).toBe("healthy");
  });

  test("GET /metrics should expose Prometheus metrics", async () => {
    const response = await request(app).get("/metrics");

    expect(response.statusCode).toBe(200);
    expect(response.text).toContain("app_up 1");
    expect(response.text).toContain("app_http_requests_total");
    expect(response.text).toContain("app_http_errors_total");
    expect(response.text).toContain("app_http_request_duration_seconds");
  });

  test("Unknown route should increment error counter and produce JSON log", async () => {
    const consoleSpy = jest.spyOn(console, "log").mockImplementation(() => {});

    try {
      const response = await request(app).get("/unknown-route");

      expect(response.statusCode).toBe(404);

      expect(consoleSpy).toHaveBeenCalled();

      const logEntry = JSON.parse(consoleSpy.mock.calls[0][0]);

      expect(logEntry.level).toBe("warn");
      expect(logEntry.statusCode).toBe(404);
      expect(logEntry.message).toBe("HTTP request completed");

      const metrics = await request(app).get("/metrics");

      expect(metrics.text).toContain(
        'app_http_errors_total{method="GET",route="unmatched",status_code="404"} 1'
      );
    } finally {
      consoleSpy.mockRestore();
    }
  });
});
