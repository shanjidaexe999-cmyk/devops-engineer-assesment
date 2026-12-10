const { spawn } = require("child_process");
const path = require("path");

describe("Graceful Shutdown Tests", () => {
  test("Server should shut down gracefully on SIGTERM", async () => {
    const child = spawn(
      process.execPath,
      [path.join(__dirname, "../src/server.js")],
      {
        env: {
          ...process.env,
          PORT: "0",
          SHUTDOWN_TIMEOUT_MS: "3000"
        }
      }
    );

    let output = "";

    child.stdout.on("data", (data) => {
      output += data.toString();
    });

    child.stderr.on("data", (data) => {
      output += data.toString();
    });

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error("Server startup timed out"));
      }, 5000);

      child.stdout.on("data", () => {
        if (output.includes('"message":"Server started"')) {
          clearTimeout(timer);
          resolve();
        }
      });

      child.once("error", reject);
    });

    const exitPromise = new Promise((resolve) => {
      child.once("exit", (code, signal) => {
        resolve({ code, signal });
      });
    });

    child.kill("SIGTERM");

    const result = await exitPromise;

    expect(result.code).toBe(0);
    expect(output).toContain("Graceful shutdown started");
    expect(output).toContain("Server closed successfully");
  }, 10000);
});
