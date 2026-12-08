import path from "node:path";
import type { Page } from "playwright";
import { config } from "./config.js";
import { logger } from "./logger.js";
import type { TaskStatus } from "./types.js";

/** Thrown when a human must take over inside neko (login expired, captcha, risk control). */
export class NeedsManualError extends Error {}

/**
 * Selectors are centralized on purpose: creator.douyin.com changes its DOM
 * regularly. Calibrate them against the live page when a publish run fails;
 * every failure leaves a screenshot in the artifact dir / MinIO.
 */
export const DOUYIN_UPLOAD_URL = "https://creator.douyin.com/creator-micro/content/upload";

const S = {
  uploadUrl: "https://creator.douyin.com/creator-micro/content/upload",
  fileInput: 'input[type="file"]',
  loginMarkers: '.login, [class*="login-panel"], text=扫码登录',
  titleInput: 'input[placeholder*="标题"], [data-e2e="title-input"]',
  descEditor: '[contenteditable="true"].zone-container, [data-e2e="desc-editor"]',
  publishButton: 'button:has-text("发布")',
  successMarker: 'text=发布成功',
} as const;

export interface DouyinParams {
  taskId: string;
  videoPath: string;
  title: string;
  description?: string;
  tags?: string[];
}

export type StepFn = (status: TaskStatus, message: string) => void;

export async function publishToDouyin(page: Page, params: DouyinParams, onStep: StepFn): Promise<string> {
  page.setDefaultTimeout(30_000);
  await page.goto(S.uploadUrl, { waitUntil: "domcontentloaded" });

  // 1. Login gate. If the upload form never appears, a human scans the QR code in neko.
  try {
    await page.locator(S.fileInput).first().waitFor({ state: "attached", timeout: 20_000 });
  } catch {
    throw new NeedsManualError(
      "upload form not found: login likely expired or a verification is showing. Open neko and take over.",
    );
  }

  // 2. Upload the video file.
  onStep("uploading", "uploading video to douyin");
  await page.locator(S.fileInput).first().setInputFiles(params.videoPath);

  // Uploading navigates to the publish editor; the title input marks readiness.
  await page.locator(S.titleInput).first().waitFor({ state: "visible", timeout: 120_000 });

  // 3. Fill metadata.
  onStep("filling_metadata", "filling title / description / tags");
  await page.locator(S.titleInput).first().fill(params.title);
  if (params.description || (params.tags && params.tags.length > 0)) {
    const tags = (params.tags ?? []).map((t) => `#${t}`).join(" ");
    const text = [params.description ?? "", tags].filter(Boolean).join(" ");
    const desc = page.locator(S.descEditor).first();
    if (await desc.count()) {
      await desc.click();
      await desc.pressSequentially(text, { delay: 10 });
    } else {
      logger.warn({ taskId: params.taskId }, "description editor not found; skipped");
    }
  }

  // TODO: cover selection (params.cover) once the cover dialog selectors are calibrated.

  // 4. Publish (or stop right before in dry-run mode).
  if (!config.dryRun) {
    onStep("publishing", "clicking publish");
    await page.locator(S.publishButton).last().click();
    await page.locator(S.successMarker).first().waitFor({ state: "visible", timeout: 60_000 });
  }

  const screenshotPath = path.join(config.artifactDir, `${params.taskId}-final.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  return screenshotPath;
}

/** Lightweight login probe used by GET /login/status and the MCP tool. */
export async function checkLogin(page: Page): Promise<boolean> {
  page.setDefaultTimeout(60_000); // 冷启动浏览器 + 首次加载抖音需要更长时间
  await page.goto(S.uploadUrl, { waitUntil: "domcontentloaded" });
  try {
    await page.locator(S.fileInput).first().waitFor({ state: "attached", timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
}
