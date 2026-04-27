import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { chromium, type Browser, type BrowserContext } from 'playwright';
import type { GhostOperatorRequest, GhostOperatorResult, JobEntry, PlatformCode } from './types.js';
import { getEngine } from './engines/index.js';
import { createJobLogger } from './lib/logger.js';
import { loadSessionState } from './lib/session-store.js';
import { mkdirSync, writeFileSync, readFileSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const PORT = parseInt(process.env.PORT ?? '3100', 10);
const SESSIONS_DIR = process.env.SESSIONS_DIR ?? './sessions';
const SCREENSHOTS_DIR = process.env.SCREENSHOTS_DIR ?? './screenshots';
const CALLBACK_BASE_URL = process.env.GHOST_CALLBACK_BASE_URL ?? 'http://localhost:3002';
const JOB_TTL_MS = parseInt(process.env.JOB_TTL_MS ?? '3600000', 10); // 1 hour default
const PID_FILE = join(SESSIONS_DIR, 'ghost-operator.pid');
const STARTED_AT = Date.now();

mkdirSync(SESSIONS_DIR, { recursive: true });
mkdirSync(SCREENSHOTS_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// PID file management (prevents zombie processes)
// ---------------------------------------------------------------------------
function writePidFile(): void {
  const oldPid = readPidFile();
  if (oldPid && oldPid !== process.pid) {
    try {
      process.kill(oldPid, 0); // check if alive
      console.error(`[Ghost] ERROR: Another instance (PID ${oldPid}) is already running. Kill it first or remove ${PID_FILE}`);
      process.exit(1);
    } catch {
      // Old PID is dead — stale file, clean it up
      console.log(`[Ghost] Stale PID file found (PID ${oldPid} dead), cleaning up`);
      try { unlinkSync(PID_FILE); } catch { /* ignore */ }
    }
  }
  writeFileSync(PID_FILE, String(process.pid));
  console.log(`[Ghost] PID file written: ${PID_FILE} (${process.pid})`);
}

function readPidFile(): number | null {
  try {
    const pid = parseInt(readFileSync(PID_FILE, 'utf-8').trim(), 10);
    return isNaN(pid) ? null : pid;
  } catch {
    return null;
  }
}

function removePidFile(): void {
  try { unlinkSync(PID_FILE); } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
// In-memory job store with TTL
// ---------------------------------------------------------------------------
const jobs = new Map<string, JobEntry>();

/** Prune completed/failed jobs older than TTL. Runs periodically. */
function pruneStaleJobs(): number {
  const cutoff = Date.now() - JOB_TTL_MS;
  let pruned = 0;
  for (const [id, job] of jobs) {
    if ((job.status === 'SUCCESS' || job.status === 'FAILED' || job.status === 'TIMEOUT') && job.createdAt < cutoff) {
      jobs.delete(id);
      pruned++;
    }
  }
  if (pruned > 0) {
    console.log(`[Ghost] Pruned ${pruned} stale jobs (TTL=${JOB_TTL_MS}ms)`);
  }
  return pruned;
}

// Prune every 5 minutes
setInterval(pruneStaleJobs, 300_000);

// ---------------------------------------------------------------------------
// Browser singleton (launch once, reuse contexts)
// ---------------------------------------------------------------------------
let browserInstance: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browserInstance || !browserInstance.isConnected()) {
    console.log('[Ghost] Launching Chromium...');
    browserInstance = await chromium.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-blink-features=AutomationControlled',
      ],
    });
    console.log('[Ghost] Chromium launched');
  }
  return browserInstance;
}

// ---------------------------------------------------------------------------
// Anti-detection: randomized UA pool
// ---------------------------------------------------------------------------
const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
];

const VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1536, height: 864 },
  { width: 1920, height: 1080 },
  { width: 1280, height: 720 },
];

function randomUA(): string {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

function randomViewport(): { width: number; height: number } {
  return VIEWPORTS[Math.floor(Math.random() * VIEWPORTS.length)];
}

// ---------------------------------------------------------------------------
// Callback sender (with retry)
// ---------------------------------------------------------------------------
async function sendCallback(result: GhostOperatorResult): Promise<void> {
  const callbackUrl = `${CALLBACK_BASE_URL}/api/ghost-callback`;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(callbackUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result),
      });

      if (response.ok) {
        console.log(`[Ghost] Callback sent successfully for job ${result.jobId}`);
        return;
      }
      console.error(`[Ghost] Callback attempt ${attempt + 1} failed: HTTP ${response.status} ${await response.text()}`);
    } catch (error) {
      console.error(`[Ghost] Callback attempt ${attempt + 1} delivery failed for job ${result.jobId}:`, error);
    }

    if (attempt < 2) {
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
    }
  }

  console.error(`[Ghost] All callback attempts failed for job ${result.jobId}`);
}

// ---------------------------------------------------------------------------
// Job executor (runs async, fire-and-forget from the request handler)
// ---------------------------------------------------------------------------
async function executeJob(request: GhostOperatorRequest): Promise<void> {
  const logger = createJobLogger(request.jobId);
  const job = jobs.get(request.jobId);

  if (!job) return;

  job.status = 'RUNNING';
  console.log(`[EXEC] Job ${request.jobId} started — platform: ${request.platform}`);
  logger.log('info', `Job started — platform: ${request.platform}`);

  let browser: Browser;
  let context: BrowserContext | null = null;

  try {
    console.log(`[EXEC] ${request.jobId} Launching browser...`);
    browser = await getBrowser();
    console.log(`[EXEC] ${request.jobId} Browser ready`);

    // Load persisted session state if available
    const savedState = loadSessionState(request.platform, SESSIONS_DIR);
    const ua = randomUA();
    const viewport = randomViewport();

    logger.log('info', `Browser context: UA=${ua.slice(0, 40)}..., viewport=${viewport.width}x${viewport.height}`);
    logger.log('info', `Session state: ${savedState ? 'loaded from disk' : 'fresh (no saved session)'}`);

    context = await browser.newContext({
      userAgent: ua,
      viewport,
      locale: 'th-TH',
      timezoneId: 'Asia/Bangkok',
      ...(savedState ? { storageState: savedState } : {}),
    });

    // Anti-detection: hide webdriver flag
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
    });

    // Get the platform engine and run
    const engine = getEngine(request.platform as PlatformCode);
    console.log(`[EXEC] ${request.jobId} Running engine...`);
    const result = await engine.run(request, context, logger, SCREENSHOTS_DIR, SESSIONS_DIR);
    console.log(`[EXEC] ${request.jobId} Engine result: ${result.status}`);

    // Update job
    job.status = result.status;
    job.result = result;
    logger.log('info', `Job completed: ${result.status} in ${result.durationMs}ms`);

    // Send callback to Next.js dashboard
    console.log(`[EXEC] ${request.jobId} Sending callback...`);
    await sendCallback(result);
    console.log(`[EXEC] ${request.jobId} Callback sent`);
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    console.error(`[EXEC] ${request.jobId} CRASHED: ${err.message}`, err.stack);
    logger.log('error', `Job crashed: ${err.message}`);

    job.status = 'FAILED';

    const result: GhostOperatorResult = {
      jobId: request.jobId,
      campaignId: request.campaignId,
      publicationId: request.publicationId,
      platform: request.platform as PlatformCode,
      status: 'FAILED',
      errorCode: 'ENGINE_CRASH',
      errorMessage: err.message,
      failedStep: 'INIT',
      durationMs: 0,
      logs: logger.getLogs(),
    };

    job.result = result;
    await sendCallback(result);
  } finally {
    if (context) {
      try {
        await context.close();
      } catch {
        // Ignore context close errors
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Express app
// ---------------------------------------------------------------------------
const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' })); // Increased for image URLs payloads

// Health check with queue metrics
app.get('/api/health', (_req, res) => {
  const byStatus: Record<string, number> = {};
  for (const job of jobs.values()) {
    byStatus[job.status] = (byStatus[job.status] || 0) + 1;
  }

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptimeMs: Date.now() - STARTED_AT,
    pid: process.pid,
    jobs: {
      total: jobs.size,
      byStatus,
    },
    browser: {
      connected: browserInstance?.isConnected() ?? false,
    },
  });
});

// Submit a new posting job
app.post('/api/post', (req, res) => {
  const body = req.body as GhostOperatorRequest;

  // Basic validation
  if (!body.jobId || !body.platform || !body.campaignId || !body.publicationId) {
    res.status(400).json({ error: 'Missing required fields: jobId, platform, campaignId, publicationId' });
    return;
  }

  if (!body.copy?.thaiHeadline) {
    res.status(400).json({ error: 'Missing copy.thaiHeadline' });
    return;
  }

  // Idempotency check — if a job with this ID already completed, return cached result
  const existing = jobs.get(body.jobId);
  if (existing && (existing.status === 'SUCCESS' || existing.status === 'FAILED')) {
    console.log(`[Ghost] Idempotent hit for job ${body.jobId} — returning cached ${existing.status}`);
    res.json({
      jobId: existing.id,
      status: existing.status,
      result: existing.result ?? null,
      idempotent: true,
    });
    return;
  }

  // Images are optional
  if (!body.images || body.images.length === 0) {
    console.log(`[Ghost] Job ${body.jobId}: no images provided — proceeding without images`);
    body.images = [];
  }

  // Create job entry
  const job: JobEntry = {
    id: body.jobId,
    status: 'QUEUED',
    createdAt: Date.now(),
    platform: body.platform as PlatformCode,
  };

  jobs.set(body.jobId, job);
  console.log(`[Ghost] Job queued: ${body.jobId} → ${body.platform}`);

  // Fire-and-forget execution
  executeJob(body).catch((err) => {
    console.error(`[Ghost] Unhandled job error for ${body.jobId}:`, err);
  });

  res.json({ jobId: body.jobId, status: 'QUEUED' });
});

// Poll job status
app.get('/api/status/:jobId', (req, res) => {
  const { jobId } = req.params;
  const job = jobs.get(jobId);

  if (!job) {
    res.status(404).json({ error: 'Job not found' });
    return;
  }

  res.json({
    jobId: job.id,
    status: job.status,
    platform: job.platform,
    createdAt: job.createdAt,
    result: job.result ?? null,
  });
});

// List all jobs
app.get('/api/jobs', (_req, res) => {
  const allJobs = Array.from(jobs.values()).map((job) => ({
    jobId: job.id,
    status: job.status,
    platform: job.platform,
    createdAt: job.createdAt,
  }));

  res.json({ jobs: allJobs, total: allJobs.length });
});

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
writePidFile();

app.listen(PORT, () => {
  console.log(`[Ghost Operator] Service running on port ${PORT}`);
  console.log(`[Ghost Operator] Callback URL: ${CALLBACK_BASE_URL}/api/ghost-callback`);
  console.log(`[Ghost Operator] Sessions dir: ${SESSIONS_DIR}`);
  console.log(`[Ghost Operator] Screenshots dir: ${SCREENSHOTS_DIR}`);
  console.log(`[Ghost Operator] Job TTL: ${JOB_TTL_MS}ms (${JOB_TTL_MS / 60000}min)`);
  console.log(`[Ghost Operator] PID: ${process.pid}`);
  console.log(`[Ghost Operator] Supported platforms: livinginsider, renthub`);
});

// Graceful shutdown
async function shutdown(signal: string): Promise<void> {
  console.log(`\n[Ghost] Received ${signal}, shutting down...`);
  removePidFile();
  if (browserInstance) {
    try {
      await browserInstance.close();
      console.log('[Ghost] Browser closed');
    } catch {
      // Ignore
    }
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Handle uncaught errors
process.on('uncaughtException', (err) => {
  console.error('[Ghost] UNCAUGHT EXCEPTION:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Ghost] UNHANDLED REJECTION:', reason);
});
