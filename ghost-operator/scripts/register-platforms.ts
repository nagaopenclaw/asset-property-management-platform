/**
 * Automated account registration script for Thai property portals.
 * Run: npx tsx scripts/register-platforms.ts
 */
import { chromium, type Browser, type Page } from 'playwright';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';

const EMAIL = 'sp.nagascope@gmail.com';
const APP_PASSWORD = 'igdytbqizeblrzrd';
const SCREENSHOTS_DIR = './screenshots/register';
mkdirSync(SCREENSHOTS_DIR, { recursive: true });

type RegResult = {
  platform: string;
  url: string;
  status: 'REGISTERED' | 'EXISTS' | 'NEEDS_CAPTCHA' | 'NEEDS_OTP' | 'FAILED' | 'BLOCKED';
  notes: string;
  screenshot?: string;
};

const results: RegResult[] = [];

async function screenshot(page: Page, name: string) {
  const path = `${SCREENSHOTS_DIR}/${name}.png`;
  await page.screenshot({ path, fullPage: true });
  return path;
}

async function registerLivingInsider(page: Page): Promise<RegResult> {
  try {
    await page.goto('https://www.livinginsider.com/register', { timeout: 30000 });
    await page.waitForTimeout(3000);
    const ss = await screenshot(page, 'livinginsider-register-page');
    
    // Check if we're on a register page or redirected
    const title = await page.title();
    const url = page.url();
    
    // Try to find signup form elements
    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i], input[placeholder*="E-mail" i]').first();
    const nameField = page.locator('input[name="name"], input[placeholder*="name" i], input[placeholder*="ชื่อ" i]').first();
    const phoneField = page.locator('input[name="phone"], input[name="tel"], input[type="tel"], input[placeholder*="phone" i], input[placeholder*="เบอร์" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("สมัคร"), button:has-text("ลงทะเบียน"), button:has-text("Register"), button:has-text("Sign"), input[type="submit"]').first();

    const hasEmail = await emailField.isVisible().catch(() => false);
    const hasPassword = await passwordField.isVisible().catch(() => false);
    const hasSubmit = await submitBtn.isVisible().catch(() => false);

    if (!hasSubmit) {
      return { platform: 'LivingInsider', url, status: 'BLOCKED', notes: `No submit button found. Title: ${title}. Screenshot saved.`, screenshot: ss };
    }

    // Fill in registration form
    if (await nameField.isVisible().catch(() => false)) {
      await nameField.fill('Naka Phayakon');
    }
    if (await phoneField.isVisible().catch(() => false)) {
      await phoneField.fill('0812345678');
    }
    if (hasEmail) {
      await emailField.fill(EMAIL);
    }
    if (hasPassword) {
      await passwordField.fill(APP_PASSWORD);
    }

    await screenshot(page, 'livinginsider-before-submit');
    await submitBtn.click();
    await page.waitForTimeout(5000);
    
    const finalSs = await screenshot(page, 'livinginsider-after-submit');
    const finalUrl = page.url();
    const finalTitle = await page.title();
    const bodyText = await page.locator('body').innerText().catch(() => '');

    // Check for success indicators
    if (bodyText.includes('สำเร็จ') || bodyText.includes('success') || bodyText.includes('ยืนยัน')) {
      return { platform: 'LivingInsider', url: finalUrl, status: 'NEEDS_OTP', notes: 'Registration submitted, likely needs email/OTP verification.', screenshot: finalSs };
    }
    if (bodyText.includes('มีอยู่แล้ว') || bodyText.includes('already') || bodyText.includes('exists')) {
      return { platform: 'LivingInsider', url: finalUrl, status: 'EXISTS', notes: 'Account already exists with this email.', screenshot: finalSs };
    }

    return { platform: 'LivingInsider', url: finalUrl, status: 'NEEDS_CAPTCHA', notes: `Submitted. Title: ${finalTitle}. May need CAPTCHA or verification.`, screenshot: finalSs };
  } catch (e: any) {
    return { platform: 'LivingInsider', url: 'https://www.livinginsider.com/register', status: 'FAILED', notes: e.message?.substring(0, 200) };
  }
}

async function registerRentHub(page: Page): Promise<RegResult> {
  try {
    await page.goto('https://renthub.in.th/register', { timeout: 30000 });
    await page.waitForTimeout(3000);
    const ss = await screenshot(page, 'renthub-register-page');
    const url = page.url();
    const title = await page.title();
    
    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("สมัคร"), button:has-text("Register"), button:has-text("Sign"), input[type="submit"]').first();

    const hasEmail = await emailField.isVisible().catch(() => false);
    const hasPassword = await passwordField.isVisible().catch(() => false);
    const hasSubmit = await submitBtn.isVisible().catch(() => false);

    if (!hasSubmit) {
      return { platform: 'RentHub', url, status: 'BLOCKED', notes: `No submit button. Title: ${title}. Screenshot saved.`, screenshot: ss };
    }

    if (hasEmail) await emailField.fill(EMAIL);
    if (hasPassword) await passwordField.fill(APP_PASSWORD);
    
    // Fill name/phone if present
    const nameField = page.locator('input[name="name"], input[placeholder*="name" i]').first();
    if (await nameField.isVisible().catch(() => false)) await nameField.fill('Naka Phayakon');

    await submitBtn.click();
    await page.waitForTimeout(5000);
    
    const finalSs = await screenshot(page, 'renthub-after-submit');
    const bodyText = await page.locator('body').innerText().catch(() => '');

    if (bodyText.includes('สำเร็จ') || bodyText.includes('success') || bodyText.includes('ยืนยัน')) {
      return { platform: 'RentHub', url: page.url(), status: 'NEEDS_OTP', notes: 'Registration submitted, needs verification.', screenshot: finalSs };
    }
    if (bodyText.includes('มีอยู่แล้ว') || bodyText.includes('already') || bodyText.includes('exists')) {
      return { platform: 'RentHub', url: page.url(), status: 'EXISTS', notes: 'Account already exists.', screenshot: finalSs };
    }

    return { platform: 'RentHub', url: page.url(), status: 'NEEDS_CAPTCHA', notes: `Submitted. May need CAPTCHA.`, screenshot: finalSs };
  } catch (e: any) {
    return { platform: 'RentHub', url: 'https://renthub.in.th/register', status: 'FAILED', notes: e.message?.substring(0, 200) };
  }
}

async function registerDDProperty(page: Page): Promise<RegResult> {
  try {
    await page.goto('https://www.ddproperty.com/en/register', { timeout: 30000 });
    await page.waitForTimeout(3000);
    const ss = await screenshot(page, 'ddproperty-register-page');
    const url = page.url();
    const title = await page.title();

    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("Register"), button:has-text("Sign"), button:has-text("สมัคร"), input[type="submit"]').first();

    const hasSubmit = await submitBtn.isVisible().catch(() => false);

    if (!hasSubmit) {
      return { platform: 'DDproperty', url, status: 'BLOCKED', notes: `No submit button. Title: ${title}. Screenshot saved.`, screenshot: ss };
    }

    if (await emailField.isVisible().catch(() => false)) await emailField.fill(EMAIL);
    if (await passwordField.isVisible().catch(() => false)) await passwordField.fill(APP_PASSWORD);

    const nameField = page.locator('input[name="name"], input[placeholder*="name" i]').first();
    if (await nameField.isVisible().catch(() => false)) await nameField.fill('Naka Phayakon');

    const phoneField = page.locator('input[name="phone"], input[type="tel"], input[placeholder*="phone" i]').first();
    if (await phoneField.isVisible().catch(() => false)) await phoneField.fill('0812345678');

    await submitBtn.click();
    await page.waitForTimeout(5000);

    const finalSs = await screenshot(page, 'ddproperty-after-submit');
    const bodyText = await page.locator('body').innerText().catch(() => '');

    if (bodyText.includes('สำเร็จ') || bodyText.includes('success') || bodyText.includes('verify') || bodyText.includes('ยืนยัน')) {
      return { platform: 'DDproperty', url: page.url(), status: 'NEEDS_OTP', notes: 'Registration submitted, needs verification.', screenshot: finalSs };
    }

    return { platform: 'DDproperty', url: page.url(), status: 'NEEDS_CAPTCHA', notes: `Submitted. May need CAPTCHA/verification.`, screenshot: finalSs };
  } catch (e: any) {
    return { platform: 'DDproperty', url: 'https://www.ddproperty.com/en/register', status: 'FAILED', notes: e.message?.substring(0, 200) };
  }
}

async function registerDotproperty(page: Page): Promise<RegResult> {
  try {
    await page.goto('https://www.dotproperty.com.th/register', { timeout: 30000 });
    await page.waitForTimeout(3000);
    const ss = await screenshot(page, 'dotproperty-register-page');
    const url = page.url();
    const title = await page.title();

    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("Register"), button:has-text("Sign"), button:has-text("สมัคร"), input[type="submit"]').first();

    const hasSubmit = await submitBtn.isVisible().catch(() => false);

    if (!hasSubmit) {
      return { platform: 'Dotproperty', url, status: 'BLOCKED', notes: `No submit button. Title: ${title}. Screenshot saved.`, screenshot: ss };
    }

    if (await emailField.isVisible().catch(() => false)) await emailField.fill(EMAIL);
    if (await passwordField.isVisible().catch(() => false)) await passwordField.fill(APP_PASSWORD);

    await submitBtn.click();
    await page.waitForTimeout(5000);

    const finalSs = await screenshot(page, 'dotproperty-after-submit');
    const bodyText = await page.locator('body').innerText().catch(() => '');

    if (bodyText.includes('success') || bodyText.includes('verify') || bodyText.includes('ยืนยัน') || bodyText.includes('สำเร็จ')) {
      return { platform: 'Dotproperty', url: page.url(), status: 'NEEDS_OTP', notes: 'Registration submitted, needs verification.', screenshot: finalSs };
    }

    return { platform: 'Dotproperty', url: page.url(), status: 'NEEDS_CAPTCHA', notes: `Submitted. May need CAPTCHA.`, screenshot: finalSs };
  } catch (e: any) {
    return { platform: 'Dotproperty', url: 'https://www.dotproperty.com.th/register', status: 'FAILED', notes: e.message?.substring(0, 200) };
  }
}

async function registerKaidee(page: Page): Promise<RegResult> {
  try {
    await page.goto('https://www.kaidee.com/register', { timeout: 30000 });
    await page.waitForTimeout(3000);
    const ss = await screenshot(page, 'kaidee-register-page');
    const url = page.url();
    const title = await page.title();

    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("สมัคร"), button:has-text("Register"), button:has-text("Sign"), input[type="submit"]').first();

    const hasSubmit = await submitBtn.isVisible().catch(() => false);

    if (!hasSubmit) {
      return { platform: 'Kaidee', url, status: 'BLOCKED', notes: `No submit button. Title: ${title}. Screenshot saved.`, screenshot: ss };
    }

    if (await emailField.isVisible().catch(() => false)) await emailField.fill(EMAIL);
    if (await passwordField.isVisible().catch(() => false)) await passwordField.fill(APP_PASSWORD);

    await submitBtn.click();
    await page.waitForTimeout(5000);

    const finalSs = await screenshot(page, 'kaidee-after-submit');
    const bodyText = await page.locator('body').innerText().catch(() => '');

    if (bodyText.includes('success') || bodyText.includes('verify') || bodyText.includes('ยืนยัน') || bodyText.includes('สำเร็จ')) {
      return { platform: 'Kaidee', url: page.url(), status: 'NEEDS_OTP', notes: 'Registration submitted, needs verification.', screenshot: finalSs };
    }

    return { platform: 'Kaidee', url: page.url(), status: 'NEEDS_CAPTCHA', notes: `Submitted. May need CAPTCHA.`, screenshot: finalSs };
  } catch (e: any) {
    return { platform: 'Kaidee', url: 'https://www.kaidee.com/register', status: 'FAILED', notes: e.message?.substring(0, 200) };
  }
}

async function registerHipflat(page: Page): Promise<RegResult> {
  try {
    await page.goto('https://www.hipflat.co.th/register', { timeout: 30000 });
    await page.waitForTimeout(3000);
    const ss = await screenshot(page, 'hipflat-register-page');
    const url = page.url();
    const title = await page.title();

    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("สมัคร"), button:has-text("Register"), button:has-text("Sign"), input[type="submit"]').first();

    const hasSubmit = await submitBtn.isVisible().catch(() => false);

    if (!hasSubmit) {
      return { platform: 'Hipflat', url, status: 'BLOCKED', notes: `No submit button. Title: ${title}. Screenshot saved.`, screenshot: ss };
    }

    if (await emailField.isVisible().catch(() => false)) await emailField.fill(EMAIL);
    if (await passwordField.isVisible().catch(() => false)) await passwordField.fill(APP_PASSWORD);

    await submitBtn.click();
    await page.waitForTimeout(5000);

    const finalSs = await screenshot(page, 'hipflat-after-submit');

    return { platform: 'Hipflat', url: page.url(), status: 'NEEDS_CAPTCHA', notes: `Submitted. May need CAPTCHA/verification.`, screenshot: finalSs };
  } catch (e: any) {
    return { platform: 'Hipflat', url: 'https://www.hipflat.co.th/register', status: 'FAILED', notes: e.message?.substring(0, 200) };
  }
}

async function registerFazWaz(page: Page): Promise<RegResult> {
  try {
    await page.goto('https://www.fazwaz.com/user/register', { timeout: 30000 });
    await page.waitForTimeout(3000);
    const ss = await screenshot(page, 'fazwaz-register-page');
    const url = page.url();
    const title = await page.title();

    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("Register"), button:has-text("Sign"), button:has-text("สมัคร"), input[type="submit"]').first();

    const hasSubmit = await submitBtn.isVisible().catch(() => false);

    if (!hasSubmit) {
      return { platform: 'FazWaz', url, status: 'BLOCKED', notes: `No submit button. Title: ${title}. Screenshot saved.`, screenshot: ss };
    }

    if (await emailField.isVisible().catch(() => false)) await emailField.fill(EMAIL);
    if (await passwordField.isVisible().catch(() => false)) await passwordField.fill(APP_PASSWORD);

    await submitBtn.click();
    await page.waitForTimeout(5000);

    const finalSs = await screenshot(page, 'fazwaz-after-submit');

    return { platform: 'FazWaz', url: page.url(), status: 'NEEDS_CAPTCHA', notes: `Submitted. May need CAPTCHA/verification.`, screenshot: finalSs };
  } catch (e: any) {
    return { platform: 'FazWaz', url: 'https://www.fazwaz.com/user/register', status: 'FAILED', notes: e.message?.substring(0, 200) };
  }
}

async function registerBaania(page: Page): Promise<RegResult> {
  try {
    await page.goto('https://www.baania.com/register', { timeout: 30000 });
    await page.waitForTimeout(3000);
    const ss = await screenshot(page, 'baania-register-page');
    const url = page.url();
    const title = await page.title();

    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("สมัคร"), button:has-text("Register"), button:has-text("Sign"), input[type="submit"]').first();

    const hasSubmit = await submitBtn.isVisible().catch(() => false);

    if (!hasSubmit) {
      return { platform: 'Baania', url, status: 'BLOCKED', notes: `No submit button. Title: ${title}. Screenshot saved.`, screenshot: ss };
    }

    if (await emailField.isVisible().catch(() => false)) await emailField.fill(EMAIL);
    if (await passwordField.isVisible().catch(() => false)) await passwordField.fill(APP_PASSWORD);

    await submitBtn.click();
    await page.waitForTimeout(5000);

    const finalSs = await screenshot(page, 'baania-after-submit');

    return { platform: 'Baania', url: page.url(), status: 'NEEDS_CAPTCHA', notes: `Submitted. May need CAPTCHA/verification.`, screenshot: finalSs };
  } catch (e: any) {
    return { platform: 'Baania', url: 'https://www.baania.com/register', status: 'FAILED', notes: e.message?.substring(0, 200) };
  }
}

async function registerPrakard(page: Page): Promise<RegResult> {
  try {
    await page.goto('https://www.prakard.com/register', { timeout: 30000 });
    await page.waitForTimeout(3000);
    const ss = await screenshot(page, 'prakard-register-page');
    const url = page.url();
    const title = await page.title();

    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("สมัคร"), button:has-text("Register"), button:has-text("Sign"), input[type="submit"]').first();

    const hasSubmit = await submitBtn.isVisible().catch(() => false);

    if (!hasSubmit) {
      return { platform: 'Prakard', url, status: 'BLOCKED', notes: `No submit button. Title: ${title}. Screenshot saved.`, screenshot: ss };
    }

    if (await emailField.isVisible().catch(() => false)) await emailField.fill(EMAIL);
    if (await passwordField.isVisible().catch(() => false)) await passwordField.fill(APP_PASSWORD);

    await submitBtn.click();
    await page.waitForTimeout(5000);

    const finalSs = await screenshot(page, 'prakard-after-submit');

    return { platform: 'Prakard', url: page.url(), status: 'NEEDS_CAPTCHA', notes: `Submitted. May need CAPTCHA/verification.`, screenshot: finalSs };
  } catch (e: any) {
    return { platform: 'Prakard', url: 'https://www.prakard.com/register', status: 'FAILED', notes: e.message?.substring(0, 200) };
  }
}

// ---- MAIN ----
async function main() {
  console.log('=== Ghost Operator - Platform Registration Bot ===\n');
  console.log(`Email: ${EMAIL}`);
  console.log(`Screenshots: ${SCREENSHOTS_DIR}\n`);

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-blink-features=AutomationControlled'],
  });

  const context = await browser.newContext({
    locale: 'th-TH',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });

  const page = await context.newPage();

  const tasks = [
    () => registerLivingInsider(page),
    () => registerRentHub(page),
    () => registerDDProperty(page),
    () => registerDotproperty(page),
    () => registerKaidee(page),
    () => registerHipflat(page),
    () => registerFazWaz(page),
    () => registerBaania(page),
    () => registerPrakard(page),
  ];

  for (const task of tasks) {
    console.log(`\nProcessing ${task.name.replace('register', '')}...`);
    try {
      const result = await task();
      results.push(result);
      console.log(`  -> ${result.status}: ${result.notes}`);
    } catch (e: any) {
      console.log(`  -> FATAL: ${e.message?.substring(0, 100)}`);
    }
  }

  await browser.close();

  // Print summary
  console.log('\n\n=== REGISTRATION SUMMARY ===');
  console.log('-'.repeat(80));
  for (const r of results) {
    const icon = r.status === 'REGISTERED' ? '[OK]' : r.status === 'EXISTS' ? '[!!]' : r.status === 'FAILED' ? '[XX]' : '[??]';
    console.log(`${icon} ${r.platform.padEnd(15)} | ${r.status.padEnd(15)} | ${r.notes.substring(0, 60)}`);
  }
  console.log('-'.repeat(80));
  console.log(`Total: ${results.length} platforms attempted`);
  console.log(`Registered: ${results.filter(r => r.status === 'REGISTERED').length}`);
  console.log(`Need verification: ${results.filter(r => r.status === 'NEEDS_OTP' || r.status === 'NEEDS_CAPTCHA').length}`);
  console.log(`Already exists: ${results.filter(r => r.status === 'EXISTS').length}`);
  console.log(`Failed/Blocked: ${results.filter(r => r.status === 'FAILED' || r.status === 'BLOCKED').length}`);

  // Save results as JSON
  writeFileSync('./screenshots/register/results.json', JSON.stringify(results, null, 2));
  console.log('\nResults saved to ./screenshots/register/results.json');
}

main().catch(console.error);
