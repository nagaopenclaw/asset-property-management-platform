/**
 * Platform registration bot - V2 (fresh context per platform).
 * Run: npx tsx scripts/register-platforms-v2.ts
 */
import { chromium, type BrowserContext, type Page } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const EMAIL = 'sp.nagascope@gmail.com';
const APP_PASSWORD = 'igdytbqizeblrzrd';
const SCREENSHOTS_DIR = './screenshots/register-v2';
mkdirSync(SCREENSHOTS_DIR, { recursive: true });

type RegResult = {
  platform: string;
  signupUrl: string;
  finalUrl: string;
  status: 'REGISTERED' | 'EXISTS' | 'NEEDS_OTP' | 'NEEDS_CAPTCHA' | 'FAILED' | 'BLOCKED' | 'GOOGLE_AUTH' | 'NO_SIGNUP_PAGE';
  notes: string;
  screenshots: string[];
};

const results: RegResult[] = [];

async function screenshot(page: Page, name: string): Promise<string> {
  const path = `${SCREENSHOTS_DIR}/${name}.png`;
  await page.screenshot({ path, fullPage: false });
  return path;
}

const PLATFORMS = [
  {
    name: 'LivingInsider',
    signupUrl: 'https://www.livinginsider.com/login',
    altUrls: ['https://www.livinginsider.com/register'],
  },
  {
    name: 'RentHub',
    signupUrl: 'https://www.renthub.in.th/',
    altUrls: ['https://www.renthub.in.th/auth/register', 'https://www.renthub.in.th/register'],
  },
  {
    name: 'DDproperty',
    signupUrl: 'https://www.ddproperty.com/en/register',
    altUrls: ['https://www.ddproperty.com/th/register'],
  },
  {
    name: 'Kaidee',
    signupUrl: 'https://www.kaidee.com/',
    altUrls: ['https://www.kaidee.com/auth/register'],
  },
  {
    name: 'Hipflat',
    signupUrl: 'https://www.hipflat.co.th/',
    altUrls: ['https://www.hipflat.co.th/en/user/register'],
  },
  {
    name: 'FazWaz',
    signupUrl: 'https://www.fazwaz.com/',
    altUrls: ['https://www.fazwaz.com/th/user/register', 'https://www.fazwaz.com/user/register'],
  },
  {
    name: 'Baania',
    signupUrl: 'https://www.baania.com/',
    altUrls: ['https://www.baania.com/register'],
  },
  {
    name: 'Prakard',
    signupUrl: 'https://www.prakard.com/',
    altUrls: ['https://www.prakard.com/register'],
  },
  {
    name: 'Dotproperty',
    signupUrl: 'https://www.dotproperty.com.th/',
    altUrls: ['https://www.dotproperty.co.th/register'],
  },
];

async function tryRegister(browser: chromium.Browser, platform: typeof PLATFORMS[0]): Promise<RegResult> {
  const screenshots: string[] = [];
  
  const context = await browser.newContext({
    locale: 'th-TH',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1280, height: 800 },
  });
  
  try {
    const page = await context.newPage();
    
    // Try main URL
    console.log(`  [${platform.name}] Navigating to ${platform.signupUrl}...`);
    let resp = await page.goto(platform.signupUrl, { timeout: 20000, waitUntil: 'domcontentloaded' }).catch(() => null);
    
    if (!resp) {
      // Try alt URLs
      for (const altUrl of platform.altUrls) {
        console.log(`  [${platform.name}] Trying alt: ${altUrl}...`);
        resp = await page.goto(altUrl, { timeout: 15000, waitUntil: 'domcontentloaded' }).catch(() => null);
        if (resp) break;
      }
    }
    
    if (!resp) {
      return { platform: platform.name, signupUrl: platform.signupUrl, finalUrl: '', status: 'FAILED', notes: 'Could not load any URL.', screenshots };
    }
    
    await page.waitForTimeout(3000);
    screenshots.push(await screenshot(page, `${platform.name.toLowerCase()}-page`));
    
    const url = page.url();
    const title = await page.title();
    console.log(`  [${platform.name}] Landed on: ${url} (title: ${title})`);
    
    // Check for Cloudflare / bot protection
    const bodyText = await page.locator('body').innerText().catch(() => '');
    if (bodyText.includes('รอสักครู่') || bodyText.includes('Just a moment') || title.includes('รอสักครู่') || title.includes('Attention Required')) {
      return { platform: platform.name, signupUrl: platform.signupUrl, finalUrl: url, status: 'NEEDS_CAPTCHA', notes: `Bot protection detected. Title: ${title}`, screenshots };
    }
    
    // Look for signup/register links on the page
    const registerLinks = page.locator('a[href*="register"], a[href*="signup"], a[href*="sign-up"], a:has-text("สมัคร"), a:has-text("Register"), a:has-text("สมัครสมาชิก"), a:has-text("ลงทะเบียน")');
    const linkCount = await registerLinks.count();
    
    if (linkCount > 0) {
      console.log(`  [${platform.name}] Found ${linkCount} register link(s), clicking first...`);
      await registerLinks.first().click();
      await page.waitForTimeout(3000);
      screenshots.push(await screenshot(page, `${platform.name.toLowerCase()}-register-form`));
    }
    
    // Check for Google Sign-In button (very common on Thai sites)
    const googleBtn = page.locator('button:has-text("Google"), a:has-text("Google"), [class*="google"], [id*="google"], iframe[src*="accounts.google"]');
    const hasGoogleAuth = await googleBtn.first().isVisible().catch(() => false);
    
    if (hasGoogleAuth) {
      const googleCount = await googleBtn.count();
      return { platform: platform.name, signupUrl: platform.signupUrl, finalUrl: page.url(), status: 'GOOGLE_AUTH', notes: `Uses Google OAuth. Found ${googleCount} Google auth element(s). Need OAuth flow implementation.`, screenshots };
    }
    
    // Try to find and fill a registration form
    const emailField = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i], input[placeholder*="อีเมล" i]').first();
    const passwordField = page.locator('input[type="password"]').first();
    const submitBtn = page.locator('button[type="submit"], button:has-text("สมัคร"), button:has-text("ลงทะเบียน"), button:has-text("Register"), button:has-text("Create"), input[type="submit"]').first();
    
    const hasEmail = await emailField.isVisible().catch(() => false);
    const hasPassword = await passwordField.isVisible().catch(() => false);
    const hasSubmit = await submitBtn.isVisible().catch(() => false);
    
    console.log(`  [${platform.name}] Form elements: email=${hasEmail}, password=${hasPassword}, submit=${hasSubmit}`);
    
    if (!hasSubmit) {
      // Check if there's a login form instead (account might exist)
      const loginBtn = page.locator('button:has-text("เข้าสู่ระบบ"), button:has-text("Login"), button:has-text("ล็อกอิน"), button:has-text("เข้าสู่")').first();
      const hasLogin = await loginBtn.isVisible().catch(() => false);
      
      return { platform: platform.name, signupUrl: platform.signupUrl, finalUrl: page.url(), status: 'NO_SIGNUP_PAGE', notes: `No registration form found. Login form present: ${hasLogin}. Title: ${title}. URL: ${url}`, screenshots };
    }
    
    // Fill form
    const nameField = page.locator('input[name="name"], input[name="fullname"], input[placeholder*="name" i], input[placeholder*="ชื่อ" i], input[placeholder*="ชื่อ-นามสกุล" i]').first();
    const phoneField = page.locator('input[name="phone"], input[name="tel"], input[name="mobile"], input[type="tel"], input[placeholder*="phone" i], input[placeholder*="เบอร์" i], input[placeholder*="โทร" i]').first();
    
    if (await nameField.isVisible().catch(() => false)) await nameField.fill('Naka Phayakon');
    if (await phoneField.isVisible().catch(() => false)) await phoneField.fill('0812345678');
    if (hasEmail) await emailField.fill(EMAIL);
    if (hasPassword) await passwordField.fill(APP_PASSWORD);
    
    screenshots.push(await screenshot(page, `${platform.name.toLowerCase()}-before-submit`));
    
    await submitBtn.click();
    await page.waitForTimeout(5000);
    
    screenshots.push(await screenshot(page, `${platform.name.toLowerCase()}-after-submit`));
    
    const afterText = await page.locator('body').innerText().catch(() => '');
    const afterTitle = await page.title();
    const afterUrl = page.url();
    
    // Detect outcome
    if (afterText.includes('สำเร็จ') || afterText.includes('success') || afterText.includes('ยืนยัน') || afterText.includes('verify') || afterText.includes('กรุณายืนยัน') || afterText.includes('ส่งอีเมล')) {
      return { platform: platform.name, signupUrl: platform.signupUrl, finalUrl: afterUrl, status: 'NEEDS_OTP', notes: `Registration submitted. Title: ${afterTitle}`, screenshots };
    }
    if (afterText.includes('มีอยู่แล้ว') || afterText.includes('already') || afterText.includes('exists') || afterText.includes('ใช้งานอยู่')) {
      return { platform: platform.name, signupUrl: platform.signupUrl, finalUrl: afterUrl, status: 'EXISTS', notes: 'Account already exists with this email.', screenshots };
    }
    
    // Generic - submitted but unclear result
    return { platform: platform.name, signupUrl: platform.signupUrl, finalUrl: afterUrl, status: 'NEEDS_CAPTCHA', notes: `Form submitted. Unclear result. Title: ${afterTitle}`, screenshots };
    
  } catch (e: any) {
    return { platform: platform.name, signupUrl: platform.signupUrl, finalUrl: '', status: 'FAILED', notes: e.message?.substring(0, 200), screenshots };
  } finally {
    await context.close();
  }
}

async function main() {
  console.log('=== Ghost Operator - Platform Registration Bot V2 ===\n');
  console.log(`Email: ${EMAIL}`);
  console.log(`Screenshots: ${SCREENSHOTS_DIR}\n`);

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-blink-features=AutomationControlled'],
  });

  for (const platform of PLATFORMS) {
    console.log(`\n--- ${platform.name} ---`);
    const result = await tryRegister(browser, platform);
    results.push(result);
    console.log(`  => ${result.status}: ${result.notes.substring(0, 100)}`);
  }

  await browser.close();

  // Print summary
  console.log('\n\n' + '='.repeat(90));
  console.log('REGISTRATION SUMMARY');
  console.log('='.repeat(90));
  for (const r of results) {
    const icon = {
      REGISTERED: '[OK]', EXISTS: '[!!]', NEEDS_OTP: '[~?]', NEEDS_CAPTCHA: '[CAP]',
      FAILED: '[XX]', BLOCKED: '[BL]', GOOGLE_AUTH: '[G]', NO_SIGNUP_PAGE: '[--]',
    }[r.status] || '[??]';
    console.log(`${icon} ${r.platform.padEnd(15)} | ${r.status.padEnd(16)} | ${r.signupUrl.substring(0, 40)}`);
    console.log(`${''.padEnd(20)} ${r.notes.substring(0, 90)}`);
    if (r.screenshots.length > 0) {
      console.log(`${''.padEnd(20)} screenshots: ${r.screenshots.join(', ')}`);
    }
    console.log('-'.repeat(90));
  }

  const counts = results.reduce((acc, r) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {} as Record<string, number>);
  console.log(`\nTotals: ${JSON.stringify(counts, null, 2)}`);

  // Save results
  writeFileSync('./screenshots/register-v2/results.json', JSON.stringify(results, null, 2));
  console.log('\nResults saved to ./screenshots/register-v2/results.json');
}

main().catch(console.error);
