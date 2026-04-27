import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Page } from 'playwright';

/**
 * Take a full-page screenshot and save to disk.
 * Returns the absolute file path.
 */
export async function takeScreenshot(
  page: Page,
  jobId: string,
  step: string,
  screenshotsDir: string,
): Promise<string> {
  const dir = join(screenshotsDir, jobId);
  mkdirSync(dir, { recursive: true });

  const timestamp = Date.now();
  const filename = `${step}-${timestamp}.png`;
  const filePath = join(dir, filename);

  await page.screenshot({ path: filePath, fullPage: true });
  return filePath;
}
