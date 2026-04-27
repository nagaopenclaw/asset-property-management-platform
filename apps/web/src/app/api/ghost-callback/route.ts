import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';

export type GhostCallbackPayload = {
  jobId: string;
  campaignId: string;
  publicationId: string;
  platform: string;
  status: 'SUCCESS' | 'FAILED' | 'ACTION_REQUIRED' | 'TIMEOUT';
  externalUrl?: string;
  postedAt?: string;
  errorCode?: string;
  errorMessage?: string;
  failedStep?: string;
  actionRequired?: 'REAUTH' | 'CAPTCHA' | 'MANUAL_REVIEW' | 'SELECTOR_UPDATE';
  actionDetail?: string;
  screenshotPath?: string;
  durationMs: number;
  logs: Array<{ timestamp: string; level: string; message: string }>;
};

export async function POST(request: Request) {
  try {
    const body: GhostCallbackPayload = await request.json();

    if (!body.jobId || !body.publicationId) {
      return Response.json({ error: 'Missing jobId or publicationId' }, { status: 400 });
    }

    // 1. Update CampaignPublication (non-fatal if not found)
    const publicationStatus = body.status === 'SUCCESS' ? 'POSTED' as const : 'DRAFT' as const;

    try {
      await prisma.campaignPublication.update({
        where: { id: body.publicationId },
        data: {
          publicationStatus,
          externalUrl: body.externalUrl ?? undefined,
          postedAt: body.postedAt ? new Date(body.postedAt) : undefined,
          lastError: body.errorMessage ?? undefined,
          operatorNotes: [
            `[Ghost Operator] ${body.status} (${body.durationMs}ms)`,
            body.errorMessage ? `Error: ${body.errorMessage}` : null,
            body.actionRequired ? `Action: ${body.actionRequired} — ${body.actionDetail}` : null,
            body.externalUrl ? `URL: ${body.externalUrl}` : null,
          ].filter(Boolean).join('\n'),
        },
      });
    } catch (pubErr) {
      console.warn('[Ghost Callback] Publication update failed (non-fatal):', pubErr);
    }

    // 2. Upsert GhostOperatorJob record
    // Try upsert first; if FK constraint fails (test jobs with fake IDs),
    // fall back to update-only (record must already exist from UI queue)
    try {
      await prisma.ghostOperatorJob.upsert({
        where: { id: body.jobId },
        update: {
          status: body.status as 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'ACTION_REQUIRED' | 'TIMEOUT',
          externalUrl: body.externalUrl ?? null,
          errorCode: body.errorCode ?? null,
          errorMessage: body.errorMessage ?? null,
          screenshotPath: body.screenshotPath ?? null,
          actionRequired: body.actionRequired ?? null,
          actionDetail: body.actionDetail ?? null,
          durationMs: body.durationMs,
          logs: JSON.stringify(body.logs),
        },
        create: {
          id: body.jobId,
          campaignId: body.campaignId,
          publicationId: body.publicationId,
          platform: body.platform,
          status: body.status as 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'ACTION_REQUIRED' | 'TIMEOUT',
          externalUrl: body.externalUrl ?? null,
          errorCode: body.errorCode ?? null,
          errorMessage: body.errorMessage ?? null,
          screenshotPath: body.screenshotPath ?? null,
          actionRequired: body.actionRequired ?? null,
          actionDetail: body.actionDetail ?? null,
          durationMs: body.durationMs,
          logs: JSON.stringify(body.logs),
        },
      });
    } catch (upsertErr: any) {
      // FK violation on create path — try update-only (record exists from UI queue)
      if (upsertErr?.code === 'P2003') {
        try {
          await prisma.ghostOperatorJob.update({
            where: { id: body.jobId },
            data: {
              status: body.status as 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'ACTION_REQUIRED' | 'TIMEOUT',
              externalUrl: body.externalUrl ?? null,
              errorCode: body.errorCode ?? null,
              errorMessage: body.errorMessage ?? null,
              screenshotPath: body.screenshotPath ?? null,
              actionRequired: body.actionRequired ?? null,
              actionDetail: body.actionDetail ?? null,
              durationMs: body.durationMs,
              logs: JSON.stringify(body.logs),
            },
          });
        } catch (updateErr) {
          console.warn('[Ghost Callback] Job update also failed:', updateErr);
        }
      } else {
        console.warn('[Ghost Callback] Job upsert failed:', upsertErr);
      }
    }

    // 3. Revalidate the campaign detail page
    revalidatePath(`/campaigns/${body.campaignId}`);

    return Response.json({ received: true, jobId: body.jobId, status: body.status });
  } catch (error) {
    console.error('[Ghost Callback] Error processing callback:', error);
    return Response.json(
      { error: 'Internal server error', message: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
