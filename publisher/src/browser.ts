import { chromium, type BrowserContext, type Page } from "playwright";
import { config } from "./config.js";
import { logger } from "./logger.js";

// 串行化自动化任务: 独立浏览器单实例, 一次只跑一个任务(发布/登录互斥)。
let queue: Promise<unknown> = Promise.resolve();

export function withPage<T>(fn: (page: Page, context: BrowserContext) => Promise<T>): Promise<T> {
  const run = queue.then(() => withBrowser(fn));
  queue = run.catch(() => undefined);
  return run;
}

async function withBrowser<T>(fn: (page: Page, context: BrowserContext) => Promise<T>): Promise<T> {
  logger.info({ profileDir: config.browserProfileDir }, "launching standalone chromium");
  const context = await chromium.launchPersistentContext(config.browserProfileDir, {
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    return await fn(page, context);
  } finally {
    await context.close().catch(() => undefined);
  }
}

// ---- 长期登录会话(扫码登录用, 浏览器保持打开直到登录完成/超时) ----
let loginContext: BrowserContext | null = null;
let loginPage: Page | null = null;
let loginStartedAt = 0;

export async function startLoginSession(startUrl: string): Promise<Page> {
  if (loginPage && Date.now() - loginStartedAt < 10 * 60_000) return loginPage;
  await closeLoginSession();
  loginContext = await chromium.launchPersistentContext(config.browserProfileDir, {
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  loginPage = loginContext.pages()[0] ?? (await loginContext.newPage());
  loginStartedAt = Date.now();
  await loginPage.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 45_000 });
  return loginPage;
}

export function getLoginPage(): Page | null {
  return loginPage && Date.now() - loginStartedAt < 10 * 60_000 ? loginPage : null;
}

export async function closeLoginSession(): Promise<void> {
  if (loginContext) {
    await loginContext.close().catch(() => undefined);
    logger.info("login session closed");
  }
  loginContext = null;
  loginPage = null;
}
