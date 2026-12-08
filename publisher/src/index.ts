import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { config } from "./config.js";
import { logger } from "./logger.js";
import { ensureDirs } from "./files.js";
import { createMcpServer } from "./mcp.js";
import { router } from "./routes.js";

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(router);

// MCP endpoint, stateless Streamable HTTP: one server+transport per request.
app.post("/mcp", async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    logger.error({ err }, "mcp request failed");
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
    }
  }
});

const methodNotAllowed = (_req: express.Request, res: express.Response) => {
  res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
};
app.get("/mcp", methodNotAllowed);
app.delete("/mcp", methodNotAllowed);

// Error handler.
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({ err }, "http error");
  res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
});

await ensureDirs();
app.listen(config.port, () => {
  logger.info({ port: config.port, profileDir: config.browserProfileDir, dryRun: config.dryRun }, "douyin-publisher listening");
});
