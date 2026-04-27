import type { Page } from 'playwright';
import type { GhostOperatorRequest } from '../types.js';
import type { JobLogger } from '../lib/logger.js';
import { humanType, delay } from '../lib/delay.js';
import { BaseEngine } from './base-engine.js';

/**
 * Property type mapping from our internal types to LivingInsider's Thai UI labels.
 * PLACEHOLDER VALUES — update after scraping the actual LivingInsider form DOM.
 */
const PROPERTY_TYPE_MAP: Record<string, string> = {
  CONDO: 'คอนโด',
  HOUSE: 'บ้าน',
  TOWNHOUSE: 'ทาวน์เฮ้าส์',
  LAND: 'ที่ดิน',
  COMMERCIAL_BUILDING: 'สำนักงาน',
  OFFICE: 'สำนักงาน',
  WAREHOUSE: 'โกดัง',
  APARTMENT: 'อพาร์ตเมนต์',
};

/**
 * LivingInsider portal automation engine.
 *
 * SELECTOR NOTES:
 * All CSS selectors are PLACEHOLDER values based on common Thai portal patterns.
 * Before running against production, scrape the actual LivingInsider DOM and update:
 *   - Login form selectors
 *   - Post form selectors
 *   - File upload selectors
 *   - Submit button selector
 *
 * Marked with // PLACEHOLDER for easy search-and-replace.
 */
export class LivingInsiderEngine extends BaseEngine {
  platform = 'livinginsider' as const;

  async login(
    page: Page,
    credentials: { email: string; password: string },
    logger: JobLogger,
  ): Promise<void> {
    // PLACEHOLDER: Update login URL after verifying LivingInsider's actual login page
    logger.log('info', 'Navigating to LivingInsider login page...');
    await page.goto('https://www.livinginsider.com/login', {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });

    await delay(1000 + Math.random() * 1000);

    // Check if already logged in (some portals redirect to dashboard)
    const currentUrl = page.url();
    if (!currentUrl.includes('login')) {
      logger.log('info', 'Already logged in (redirected away from login page)');
      return;
    }

    // PLACEHOLDER: Update selectors for actual login form fields
    const emailSelector = '#login-email';    // PLACEHOLDER
    const passwordSelector = '#login-password'; // PLACEHOLDER
    const submitSelector = 'button[type="submit"]'; // PLACEHOLDER

    // Check for CAPTCHA before attempting login
    const pageContent = await page.content();
    if (pageContent.includes('captcha') || pageContent.includes('CAPTCHA') || pageContent.includes('recaptcha')) {
      logger.log('warn', 'CAPTCHA detected on login page');
      throw Object.assign(new Error('CAPTCHA detected on login page'), {
        actionRequired: 'CAPTCHA' as const,
        actionDetail: 'Solve the CAPTCHA manually, then re-run the job',
      });
    }

    // Wait for email field to appear
    await page.waitForSelector(emailSelector, { timeout: 10000 });

    // Type credentials with human-like timing
    await humanType(page, emailSelector, credentials.email);
    await delay(500 + Math.random() * 500);
    await humanType(page, passwordSelector, credentials.password);
    await delay(800 + Math.random() * 700);

    // Click submit
    await page.click(submitSelector);

    // Wait for navigation — use waitForURL instead of deprecated waitForNavigation
    try {
      await page.waitForURL((url) => !url.toString().includes('login'), { timeout: 15000 });
    } catch {
      // Check for error messages on the page
      const content = await page.content();
      if (content.includes('รหัสผ่านไม่ถูกต้อง') || content.includes('invalid') || content.includes('error')) {
        throw Object.assign(new Error('Login failed — invalid credentials or unexpected error'), {
          actionRequired: 'REAUTH' as const,
          actionDetail: 'Credentials may have changed. Re-authenticate and save new session.',
        });
      }
      throw Object.assign(new Error('Login did not redirect — possible CAPTCHA or site change'), {
        actionRequired: 'REAUTH' as const,
        actionDetail: 'Login form did not redirect. Check credentials and site state.',
      });
    }

    logger.log('info', 'Login successful — redirected to dashboard');
  }

  async navigateToPostForm(page: Page, logger: JobLogger): Promise<void> {
    // PLACEHOLDER: Update post listing URL
    const postUrl = 'https://www.livinginsider.com/post';
    logger.log('info', `Navigating to post form: ${postUrl}`);

    // Try clicking the nav link first, fall back to direct URL
    try {
      const navLink = page.locator('a[href*="post"], a:has-text("ลงประกาศ"), a:has-text("Post")').first();
      if (await navLink.isVisible({ timeout: 3000 })) {
        await navLink.click();
        await page.waitForURL((url) => url.toString().includes('post'), { timeout: 10000 });
        logger.log('info', 'Navigated via nav link');
        return;
      }
    } catch {
      logger.log('info', 'Nav link not found, using direct URL');
    }

    await page.goto(postUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Wait for the form to appear
    // PLACEHOLDER: Update selector to match actual form
    await page.waitForSelector('#post-title, form, [name="title"]', { timeout: 10000 });
    logger.log('info', 'Post form loaded');
  }

  async fillForm(page: Page, request: GhostOperatorRequest, logger: JobLogger): Promise<void> {
    // ---- Property Type Selection ----
    const propertyLabel = PROPERTY_TYPE_MAP[request.property.propertyType] ?? 'อื่นๆ';
    logger.log('info', `Selecting property type: ${propertyLabel}`);

    // PLACEHOLDER: Update selector for property type radio/dropdown
    try {
      const typeRadio = page.locator(`input[type="radio"][value*="${propertyLabel}"], label:has-text("${propertyLabel}")`).first();
      if (await typeRadio.isVisible({ timeout: 3000 })) {
        await typeRadio.click();
        await delay(500);
      }
    } catch {
      logger.log('warn', `Property type selector not found for "${propertyLabel}" — may need manual selection`);
    }

    // ---- Transaction Type: For Rent ----
    // PLACEHOLDER: Update selector
    try {
      const rentOption = page.locator('input[value="rent"], label:has-text("ให้เช่า"), label:has-text("เช่า")').first();
      if (await rentOption.isVisible({ timeout: 3000 })) {
        await rentOption.click();
        await delay(500);
      }
    } catch {
      logger.log('warn', 'Rent type selector not found — form may default to rent');
    }

    // ---- Title ----
    // PLACEHOLDER: #post-title
    const titleSelector = '#post-title, [name="title"], #title';
    try {
      await page.waitForSelector(titleSelector, { timeout: 5000 });
      await humanType(page, titleSelector, request.copy.thaiHeadline);
      logger.log('info', 'Title filled');
    } catch {
      logger.log('warn', 'Title selector not found');
    }

    await delay(300 + Math.random() * 400);

    // ---- Description ----
    // PLACEHOLDER: #post-description
    const descSelector = '#post-description, [name="description"], #description, textarea[name*="detail"]';
    try {
      const descField = page.locator(descSelector).first();
      if (await descField.isVisible({ timeout: 3000 })) {
        await humanType(page, descSelector, request.copy.portalNeutral);
        logger.log('info', 'Description filled');
      }
    } catch {
      logger.log('warn', 'Description selector not found');
    }

    await delay(300 + Math.random() * 400);

    // ---- Price ----
    if (request.pricing.rentAmount != null) {
      // PLACEHOLDER: #price-input
      const priceSelector = '#price-input, [name="price"], #price, input[name*="rent"]';
      try {
        const priceField = page.locator(priceSelector).first();
        if (await priceField.isVisible({ timeout: 3000 })) {
          await priceField.fill(String(request.pricing.rentAmount));
          logger.log('info', `Price filled: ${request.pricing.rentAmount}`);
        }
      } catch {
        logger.log('warn', 'Price selector not found');
      }
      await delay(300);
    }

    // ---- Area ----
    const area = request.property.usableAreaSqm ?? request.unit.areaSqm;
    if (area != null) {
      // PLACEHOLDER: #area-input
      const areaSelector = '#area-input, [name="area"], input[name*="size"], input[name*="area"]';
      try {
        const areaField = page.locator(areaSelector).first();
        if (await areaField.isVisible({ timeout: 3000 })) {
          await areaField.fill(String(area));
          logger.log('info', `Area filled: ${area} sqm`);
        }
      } catch {
        logger.log('warn', 'Area selector not found');
      }
      await delay(200);
    }

    // ---- Bedrooms ----
    if (request.property.bedroomCount != null) {
      // PLACEHOLDER: #bedroom-input
      const bedSelector = '#bedroom-input, [name="bedroom"], input[name*="bed"]';
      try {
        const bedField = page.locator(bedSelector).first();
        if (await bedField.isVisible({ timeout: 3000 })) {
          await bedField.fill(String(request.property.bedroomCount));
        }
      } catch {
        // ignore
      }
    }

    // ---- Bathrooms ----
    if (request.property.bathroomCount != null) {
      // PLACEHOLDER: #bathroom-input
      const bathSelector = '#bathroom-input, [name="bathroom"], input[name*="bath"]';
      try {
        const bathField = page.locator(bathSelector).first();
        if (await bathField.isVisible({ timeout: 3000 })) {
          await bathField.fill(String(request.property.bathroomCount));
        }
      } catch {
        // ignore
      }
    }

    // ---- District / Province ----
    if (request.property.district) {
      // PLACEHOLDER: Update with actual select/autocomplete selector
      const districtSelector = '#district, [name="district"], select[name*="district"]';
      try {
        const districtField = page.locator(districtSelector).first();
        if (await districtField.isVisible({ timeout: 3000 })) {
          // Try selecting from dropdown; fall back to typing
          const tag = await districtField.evaluate((el) => el.tagName.toLowerCase());
          if (tag === 'select') {
            await districtField.selectOption({ label: request.property.district });
          } else {
            await humanType(page, districtSelector, request.property.district);
          }
          logger.log('info', `District filled: ${request.property.district}`);
        }
      } catch {
        logger.log('warn', `District selector not found for "${request.property.district}"`);
      }
    }

    // ---- Contact ----
    if (request.contact.value) {
      // PLACEHOLDER: #contact-input
      const contactPrefix = request.contact.method === 'LINE' ? 'LINE: ' : '';
      const contactSelector = '#contact-input, [name="contact"], input[name*="phone"], input[name*="contact"]';
      try {
        const contactField = page.locator(contactSelector).first();
        if (await contactField.isVisible({ timeout: 3000 })) {
          await humanType(page, contactSelector, `${contactPrefix}${request.contact.value}`);
          logger.log('info', `Contact filled: ${contactPrefix}${request.contact.value}`);
        }
      } catch {
        logger.log('warn', 'Contact selector not found');
      }
    }

    logger.log('info', 'Form fill complete');
  }

  async uploadImages(page: Page, imagePaths: string[], logger: JobLogger): Promise<void> {
    if (imagePaths.length === 0) {
      logger.log('warn', 'No images to upload');
      return;
    }

    // PLACEHOLDER: Update file input selector
    // LivingInsider may have a single file input or a multi-upload zone
    const fileInputSelector = 'input[type="file"]';

    try {
      const fileInput = page.locator(fileInputSelector).first();
      await fileInput.waitFor({ state: 'attached', timeout: 5000 });

      // Upload hero image first
      if (imagePaths.length > 0) {
        await fileInput.setInputFiles(imagePaths[0]);
        logger.log('info', `Uploaded hero image: ${imagePaths[0]}`);
        await delay(2000 + Math.random() * 2000); // Wait for upload processing
      }

      // For remaining images, look for an "add more" button or a separate input
      if (imagePaths.length > 1) {
        // Try to find additional file inputs (some portals add new inputs dynamically)
        const addButtons = page.locator('button:has-text("เพิ่ม"), button:has-text("Add"), button:has-text("+"), .add-photo');
        const additionalInputs = page.locator(fileInputSelector);

        for (let i = 1; i < imagePaths.length; i++) {
          try {
            // Check if a new file input appeared
            const inputCount = await additionalInputs.count();
            if (inputCount > 1) {
              await additionalInputs.nth(inputCount - 1).setInputFiles(imagePaths[i]);
            } else if (await addButtons.count() > 0) {
              await addButtons.first().click();
              await delay(1000);
              await page.locator(fileInputSelector).last().setInputFiles(imagePaths[i]);
            } else {
              // Last resort: try setting all files at once on the original input
              if (i === 1) {
                await fileInput.setInputFiles(imagePaths);
                logger.log('info', `Batch-uploaded ${imagePaths.length} images`);
                break;
              }
            }

            logger.log('info', `Uploaded image ${i + 1}/${imagePaths.length}: ${imagePaths[i]}`);
            await delay(1500 + Math.random() * 1500);
          } catch (uploadErr) {
            logger.log('warn', `Failed to upload image ${i + 1}: ${uploadErr instanceof Error ? uploadErr.message : String(uploadErr)}`);
          }
        }
      }

      // Wait for thumbnails to appear
      try {
        await page.waitForSelector('.thumbnail, .preview, .photo-item, img[src*="upload"]', { timeout: 15000 });
        logger.log('info', 'Image thumbnails detected — uploads processed');
      } catch {
        logger.log('warn', 'Could not detect upload thumbnails — images may still be processing');
      }
    } catch (error) {
      logger.log('error', `Image upload failed: ${error instanceof Error ? error.message : String(error)}`);
      throw new Error(`Image upload failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async submit(
    page: Page,
    logger: JobLogger,
  ): Promise<{ success: boolean; externalUrl?: string; error?: string }> {
    // PLACEHOLDER: Update submit button selector
    const submitSelector = '#submit-btn, button[type="submit"], button:has-text("ลงประกาศ"), button:has-text("Submit"), button:has-text("บันทึก")';

    try {
      const submitButton = page.locator(submitSelector).first();
      await submitButton.waitFor({ state: 'visible', timeout: 5000 });

      // Scroll to make button visible
      await submitButton.scrollIntoViewIfNeeded();
      await delay(1000 + Math.random() * 1000);

      // Click submit
      await submitButton.click();
      logger.log('info', 'Submit button clicked');

      // Wait for navigation or success indicator
      await page.waitForURL(
        (url) => !url.toString().includes('/post'),
        { timeout: 20000 },
      ).catch(() => {
        logger.log('warn', 'URL did not change after submit — checking for error messages');
      });

      await delay(2000); // Let the page settle

      const finalUrl = page.url();
      const pageContent = await page.content();

      // Check for success indicators
      const successPatterns = ['SUCCESS', 'สำเร็จ', 'บันทึก', 'โพสต์', 'published', 'created'];
      const errorPatterns = ['ERROR', 'ผิดพลาด', 'ไม่สำเร็จ', 'required', 'จำเป็นต้องกรอก', 'invalid'];

      const hasSuccess = successPatterns.some((p) => pageContent.toLowerCase().includes(p.toLowerCase()));
      const hasError = errorPatterns.some((p) => pageContent.toLowerCase().includes(p.toLowerCase()));

      if (hasError && !hasSuccess) {
        // Try to extract error message
        const errorEl = page.locator('.error, .alert-danger, .notice, [class*="error"], [role="alert"]').first();
        const errorMsg = await errorEl.textContent().catch(() => null);
        return {
          success: false,
          error: errorMsg ?? 'Form submission returned an error',
        };
      }

      // If we're on a listing page (URL contains an ID or slug), it's likely a success
      if (hasSuccess || finalUrl.match(/\/\d+|\/[a-z0-9-]{10,}/)) {
        return {
          success: true,
          externalUrl: finalUrl,
        };
      }

      // Ambiguous — return success with current URL
      return {
        success: true,
        externalUrl: finalUrl,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
