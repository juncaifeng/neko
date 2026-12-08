import path from "node:path";
import { config } from "./config.js";
import { withPage } from "./browser.js";
import { checkLogin, NeedsManualError, publishToDouyin } from "./douyin.js";
import { downloadObject, listObjects, putArtifact, type MinioObject } from "./minio.js";
import { resolveFile } from "./files.js";
import { createTask, getTask, listTasks, updateTask } from "./tasks.js";
import { logger } from "./logger.js";
import type { PublishInput, Task } from "./types.js";

export function submitPublish(input: PublishInput): Task {
  const task = createTask(input);
  void runPublish(task.id).catch((err) => {
    logger.error({ taskId: task.id, err }, "unhandled publish error");
    updateTask(task.id, "failed", { error: String(err) });
  });
  return task;
}

async function runPublish(taskId: string): Promise<void> {
  const task = getTask(taskId);
  if (!task) return;

  try {
    // Resolve the video source to a local path.
    updateTask(taskId, "resolving_source");
    const videoPath = await resolveSourcePath(task.input);

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("task timed out")), config.taskTimeoutMs),
    );

    const work = withPage(async (page) => {
      updateTask(taskId, "connecting_browser");
      const screenshotPath = await publishToDouyin(page, { taskId, videoPath, ...task.input }, (status, message) =>
        updateTask(taskId, status, { message }),
      );
      const screenshot = await putArtifact(`${taskId}-final.png`, screenshotPath).catch(() => undefined);
      updateTask(taskId, "success", {
        message: config.dryRun ? "dry run finished (publish button not clicked)" : "published",
        screenshot,
      });
    });

    await Promise.race([work, timeout]);
  } catch (err) {
    if (err instanceof NeedsManualError) {
      updateTask(taskId, "needs_manual", { message: err.message });
    } else {
      updateTask(taskId, "failed", { error: err instanceof Error ? err.message : String(err) });
    }
  }
}

async function resolveSourcePath(input: PublishInput): Promise<string> {
  const { source } = input;
  if (source.type === "file") return resolveFile(source.fileId);
  const dest = path.join(config.uploadDir, `minio-${Date.now()}-${path.basename(source.key)}`);
  await downloadObject(source.bucket, source.key, dest);
  return dest;
}

export async function probeLogin(): Promise<boolean> {
  return withPage((page) => checkLogin(page));
}

export { getTask, listTasks, listObjects };
export type { MinioObject };
