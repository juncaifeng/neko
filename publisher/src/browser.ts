import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { config } from "./config.js";
import { logger } from "./logger.js";

// Serializes automation runs: the browser is shared with humans viewing neko,
// so only one publish task may drive it at a time.
let queue: Promise<unknown> = Promise.resolve();

export async function withPage<T>(fn: (page: Page, context: BrowserContext) => Promise<T>): Promise<T> {
  const run = queue.then(() => withBrowser(fn));
  queue = run.catch(() => undefined);
  return run;
}

async function withBrowser<T>(fn: (page: Page, context: BrowserContext) => Promise<T>): Promise<T> {
  logger.info({ cdpUrl: config.cdpUrl }, "connecting to neko chromium over CDP");
  const browser: Browser = await chromium.connectOverCDP(config.cdpUrl, { timeout: 30_000 });
  try {
    const context = browser.contexts()[0];
    if (!context) throw new Error("no browser context found over CDP");
    const page = await context.newPage();
    try {
      return await fn(page, context);
    } finally {
      await page.close().catch(() => undefined);
    }
  } finally {
    // Disconnects the CDP session only; the neko browser keeps running.
    await browser.close().catch(() => undefined);
  }
}
