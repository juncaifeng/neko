import path from "node:path";
import { config } from "./config.js";
import { withPage } from "./browser.js";
import { checkLogin, NeedsManualError, publishToDouyin, DOUYIN_UPLOAD_URL } from "./douyin.js";
import { startLoginSession, getLoginPage, closeLoginSession } from "./browser.js";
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
  // 登录会话进行中时复用同一页面(同一 profile 不能被两个浏览器实例占用)
  const active = getLoginPage();
  if (active) return checkLogin(active);
  return withPage((page) => checkLogin(page));
}

/** 打开抖音登录页并保持浏览器会话, 供用户扫码(GET /login/screenshot) */
export async function beginLogin(): Promise<void> {
  await startLoginSession(DOUYIN_UPLOAD_URL);
}

export async function loginScreenshot(): Promise<Buffer | null> {
  const page = getLoginPage();
  if (!page) return null;
  return page.screenshot({ type: "png" });
}

export { closeLoginSession };

export { getTask, listTasks, listObjects };
export type { MinioObject };
