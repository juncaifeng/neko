import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getTask, listObjects, listTasks, probeLogin, submitPublish } from "./service.js";
import type { PublishInput } from "./types.js";

function json(data: unknown): { content: Array<{ type: "text"; text: string }> } {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

export function createMcpServer(): McpServer {
  const server = new McpServer({ name: "douyin-publisher", version: "0.1.0" });

  server.registerTool(
    "publish_douyin_video",
    {
      title: "Publish a video to Douyin",
      description:
        "Queue a Douyin publish task via the shared neko browser. Video source is either a MinIO object " +
        "(minioBucket + minioKey) or a previously uploaded fileId. Returns a taskId; poll get_task_status. " +
        'If status becomes "needs_manual", a human must scan the login QR code or solve the verification in neko.',
      inputSchema: {
        title: z.string().min(1).max(100),
        description: z.string().max(2000).optional(),
        tags: z.array(z.string()).max(20).optional(),
        minioBucket: z.string().optional(),
        minioKey: z.string().optional(),
        fileId: z.string().uuid().optional(),
      },
    },
    async (args) => {
      const source =
        args.minioBucket && args.minioKey
          ? { type: "minio" as const, bucket: args.minioBucket, key: args.minioKey }
          : args.fileId
            ? { type: "file" as const, fileId: args.fileId }
            : null;
      if (!source) throw new Error("provide either minioBucket+minioKey or fileId");
      const input: PublishInput = { source, title: args.title, description: args.description, tags: args.tags };
      const task = submitPublish(input);
      return json({ taskId: task.id, status: task.status });
    },
  );

  server.registerTool(
    "get_task_status",
    {
      title: "Get publish task status",
      description: "Poll a task by id. Statuses: queued, resolving_source, connecting_browser, uploading, " +
        "filling_metadata, publishing, success, needs_manual, failed.",
      inputSchema: { taskId: z.string().uuid() },
    },
    async ({ taskId }) => {
      const task = getTask(taskId);
      if (!task) throw new Error("task not found");
      return json(task);
    },
  );

  server.registerTool(
    "list_tasks",
    { title: "List recent publish tasks", inputSchema: { limit: z.number().int().max(200).optional() } },
    async ({ limit }) => json(listTasks(limit ?? 50)),
  );

  server.registerTool(
    "list_minio_files",
    {
      title: "List MinIO objects",
      description: "List objects in a MinIO bucket, e.g. to pick a video for publishing.",
      inputSchema: {
        bucket: z.string().min(1),
        prefix: z.string().optional(),
        recursive: z.boolean().optional(),
      },
    },
    async ({ bucket, prefix, recursive }) => json(await listObjects(bucket, prefix ?? "", recursive ?? false)),
  );

  server.registerTool(
    "check_douyin_login",
    {
      title: "Check Douyin login status",
      description: "Opens the creator upload page in the shared browser and reports whether the session is logged in.",
      inputSchema: {},
    },
    async () => json({ loggedIn: await probeLogin() }),
  );

  return server;
}
