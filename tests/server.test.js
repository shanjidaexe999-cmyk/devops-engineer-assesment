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

  test("GET /metrics should return app_up 1", async () => {
    const response = await request(app).get("/metrics");

    expect(response.statusCode).toBe(200);
    expect(response.text).toBe("app_up 1\n");
  });
});
