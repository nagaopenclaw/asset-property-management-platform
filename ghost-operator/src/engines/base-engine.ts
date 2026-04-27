import type { Page, BrowserContext } from 'playwright';
import type { GhostOperatorRequest, GhostOperatorResult, PlatformCode } from '../types.js';
import type { JobLogger } from '../lib/logger.js';
import { resolveImages } from '../lib/media-resolve.js';
import { takeScreenshot } from '../lib/screenshot.js';
import { saveSessionState } from '../lib/session-store.js';
import { delay } from '../lib/delay.js';

/**
 * Abstract base class for all portal automation engines.
 * Each platform extends this and implements the 5 core steps.
 */
export abstract class BaseEngine {
  abstract platform: PlatformCode;

  /**
   * Step 1: Authenticate with the portal.
   * Should check for existing session first (page may already be logged in).
   * Throw with message containing 'CAPTCHA' to trigger CAPTCHA handling.
   * Throw with message containing 'REAUTH' to trigger re-authentication flow.
   */
  abstract login(
    page: Page,
    credentials: { email: string; password: string },
    logger: JobLogger,
  ): Promise<void>;

  /**
   * Step 2: Navigate to the listing creation form.
   */
  abstract navigateToPostForm(page: Page, logger: JobLogger): Promise<void>;

  /**
   * Step 3: Fill all form fields with listing data.
   */
  abstract fillForm(page: Page, request: GhostOperatorRequest, logger: JobLogger): Promise<void>;

  /**
   * Step 4: Upload property images.
   */
  abstract uploadImages(page: Page, imagePaths: string[], logger: JobLogger): Promise<void>;

  /**
   * Step 5: Submit the form and capture the result.
   * Returns the live listing URL on success.
   */
  abstract submit(
    page: Page,
    logger: JobLogger,
  ): Promise<{ success: boolean; externalUrl?: string; error?: string }>;

  /**
   * Main orchestration method. Handles the full lifecycle:
   * resolve images → screenshot → login → navigate → fill → upload → screenshot → submit → capture → report
   */
  async run(
    request: GhostOperatorRequest,
    context: BrowserContext,
    logger: JobLogger,
    screenshotsDir: string,
    sessionsDir: string,
  ): Promise<GhostOperatorResult> {
    const startTime = Date.now();
    const page = await context.newPage();

    try {
      // 1. Resolve images to local files
      logger.log('info', `Resolving ${request.images.length} images...`);
      const imagePaths = await resolveImages(request.images, request.jobId, logger);
      logger.log('info', `Images resolved: ${imagePaths.length} files`);

      // 2. Screenshot before login (landing page state)
      await takeScreenshot(page, request.jobId, '01-landing', screenshotsDir);

      // 3. Session warming — visit platform homepage first
      const HOMEPAGES: Record<string, string> = {
        livinginsider: 'https://www.livinginsider.com/',
        renthub: 'https://www.renthub.in.th/',
        ddproperty: 'https://www.ddproperty.com/',
        kaidee: 'https://www.kaidee.com/',
        fazwaz: 'https://www.fazwaz.com/',
        baania: 'https://www.baania.com/',
      };
      const homepage = HOMEPAGES[this.platform] ?? `https://www.${this.platform}.com/`;
      logger.log('info', `Warming session on ${this.platform}...`);
      try {
        await page.goto(homepage, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await delay(2000 + Math.random() * 2000);
        await page.evaluate(() => window.scrollBy(0, 300));
        await delay(1000);
      } catch {
        logger.log('warn', 'Homepage warm-up timed out, proceeding to login');
      }

      // 4. Login — check auth method (email+password vs Google OAuth)
      logger.log('info', 'Starting login flow...');
      const email = process.env[`${this.platform.toUpperCase()}_EMAIL`] ?? '';
      const password = process.env[`${this.platform.toUpperCase()}_PASSWORD`] ?? '';
      const authMethod = process.env[`${this.platform.toUpperCase()}_AUTH_METHOD`] ?? '';

      if (!email) {
        throw Object.assign(new Error('Missing credentials — set env vars'), {
          actionRequired: 'REAUTH' as const,
          actionDetail: `Set ${this.platform.toUpperCase()}_EMAIL environment variable`,
        });
      }

      if (authMethod === 'google_oauth') {
        throw Object.assign(new Error('Google OAuth login not yet supported for this platform'), {
          actionRequired: 'REAUTH' as const,
          actionDetail: `${this.platform} uses Google OAuth. Manual login + session save required first.`,
        });
      }

      if (!password) {
        throw Object.assign(new Error('Missing password — set env vars'), {
          actionRequired: 'REAUTH' as const,
          actionDetail: `Set ${this.platform.toUpperCase()}_PASSWORD environment variable`,
        });
      }

      await this.login(page, { email, password }, logger);
      logger.log('info', 'Login successful');

      // 5. Navigate to post form
      logger.log('info', 'Navigating to listing form...');
      await this.navigateToPostForm(page, logger);

      // 6. Fill form fields
      logger.log('info', 'Filling form fields...');
      await this.fillForm(page, request, logger);
      logger.log('info', 'Form fields populated');

      // 7. Upload images
      logger.log('info', `Uploading ${imagePaths.length} images...`);
      await this.uploadImages(page, imagePaths, logger);
      logger.log('info', 'Image upload complete');

      // 8. Screenshot before submit
      const preSubmitScreenshot = await takeScreenshot(page, request.jobId, '03-pre-submit', screenshotsDir);

      // 9. Submit
      logger.log('info', 'Submitting listing...');
      await delay(1000 + Math.random() * 1000); // Human-like pause before submit
      const submitResult = await this.submit(page, logger);

      if (!submitResult.success) {
        const errScreenshot = await takeScreenshot(page, request.jobId, '04-submit-error', screenshotsDir);
        return {
          jobId: request.jobId,
          campaignId: request.campaignId,
          publicationId: request.publicationId,
          platform: request.platform,
          status: 'FAILED',
          errorCode: 'SUBMIT_FAILED',
          errorMessage: submitResult.error ?? 'Unknown submit error',
          failedStep: 'SUBMIT',
          screenshotPath: errScreenshot,
          durationMs: Date.now() - startTime,
          logs: logger.getLogs(),
        };
      }

      // 10. Success screenshot
      const successScreenshot = await takeScreenshot(page, request.jobId, '05-success', screenshotsDir);

      // 11. Save session state
      try {
        const state = await context.storageState();
        saveSessionState(request.platform, sessionsDir, state);
        logger.log('info', 'Session state saved');
      } catch {
        logger.log('warn', 'Failed to save session state');
      }

      return {
        jobId: request.jobId,
        campaignId: request.campaignId,
        publicationId: request.publicationId,
        platform: request.platform,
        status: 'SUCCESS',
        externalUrl: submitResult.externalUrl,
        postedAt: new Date().toISOString(),
        screenshotPath: successScreenshot,
        durationMs: Date.now() - startTime,
        logs: logger.getLogs(),
      };
    } catch (error) {
      const err = error as Error & { actionRequired?: string; actionDetail?: string };
      const errScreenshot = await takeScreenshot(page, request.jobId, '06-error', screenshotsDir);

      logger.log('error', `Job failed: ${err.message}`);

      // Save session even on failure (cookies may still be valid)
      try {
        const state = await context.storageState();
        saveSessionState(request.platform, sessionsDir, state);
      } catch {
        // Ignore — session save is best-effort
      }

      if (err.actionRequired) {
        return {
          jobId: request.jobId,
          campaignId: request.campaignId,
          publicationId: request.publicationId,
          platform: request.platform,
          status: 'ACTION_REQUIRED',
          actionRequired: err.actionRequired as 'REAUTH' | 'CAPTCHA' | 'MANUAL_REVIEW' | 'SELECTOR_UPDATE',
          actionDetail: err.actionDetail ?? err.message,
          screenshotPath: errScreenshot,
          durationMs: Date.now() - startTime,
          logs: logger.getLogs(),
        };
      }

      return {
        jobId: request.jobId,
        campaignId: request.campaignId,
        publicationId: request.publicationId,
        platform: request.platform,
        status: 'FAILED',
        errorCode: 'ENGINE_ERROR',
        errorMessage: err.message,
        failedStep: 'UNKNOWN',
        screenshotPath: errScreenshot,
        durationMs: Date.now() - startTime,
        logs: logger.getLogs(),
      };
    } finally {
      await page.close();
    }
  }
}
