import { prisma } from '@/lib/prisma';
import { formatDateTime } from '@/lib/format';
import type { GhostJobStatus } from '@prisma/client';

type GhostJob = {
  id: string;
  platform: string;
  status: GhostJobStatus;
  externalUrl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  screenshotPath: string | null;
  actionRequired: string | null;
  actionDetail: string | null;
  durationMs: number | null;
  createdAt: Date;
  updatedAt: Date;
};

const STATUS_STYLES: Record<GhostJobStatus, { bg: string; text: string; label: string }> = {
  QUEUED: { bg: 'bg-zinc-100', text: 'text-zinc-700', label: '⏳ Queued' },
  RUNNING: { bg: 'bg-blue-50', text: 'text-blue-700', label: '🔄 Running' },
  SUCCESS: { bg: 'bg-emerald-50', text: 'text-emerald-700', label: '✅ Success' },
  FAILED: { bg: 'bg-rose-50', text: 'text-rose-700', label: '❌ Failed' },
  ACTION_REQUIRED: { bg: 'bg-amber-50', text: 'text-amber-700', label: '⚠️ Action Required' },
  TIMEOUT: { bg: 'bg-orange-50', text: 'text-orange-700', label: '⏱ Timeout' },
};

export async function GhostOperatorPanel({
  publicationId,
  campaignId,
}: {
  publicationId: string;
  campaignId: string;
}) {
  const jobs = await prisma.ghostOperatorJob.findMany({
    where: { publicationId },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });

  if (jobs.length === 0) {
    return (
      <div className="mt-3 rounded-2xl border border-dashed border-zinc-300 p-4 text-center">
        <p className="text-sm text-zinc-500">No Ghost Operator jobs yet</p>
        <p className="mt-1 text-xs text-zinc-400">Use the button below to auto-post via headless browser</p>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
        Ghost Operator Jobs ({jobs.length})
      </p>
      {jobs.map((job) => {
        const style = STATUS_STYLES[job.status];
        return (
          <div key={job.id} className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <div className="flex items-center justify-between">
              <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${style.bg} ${style.text}`}>
                {style.label}
              </span>
              <span className="text-xs text-zinc-400">{formatDateTime(new Date(job.createdAt))}</span>
            </div>

            <div className="mt-2 grid gap-1 text-xs text-zinc-600">
              <div className="flex justify-between">
                <span>Platform:</span>
                <span className="font-medium text-zinc-800">{job.platform}</span>
              </div>
              {job.durationMs != null ? (
                <div className="flex justify-between">
                  <span>Duration:</span>
                  <span className="font-medium text-zinc-800">{(job.durationMs / 1000).toFixed(1)}s</span>
                </div>
              ) : null}
              {job.externalUrl ? (
                <div className="flex justify-between">
                  <span>Listing URL:</span>
                  <a
                    href={job.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-emerald-700 hover:underline"
                  >
                    Open listing
                  </a>
                </div>
              ) : null}
            </div>

            {job.errorMessage ? (
              <div className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">
                <p className="font-semibold">Error:</p>
                <p className="mt-0.5 break-words">{job.errorMessage}</p>
              </div>
            ) : null}

            {job.actionRequired ? (
              <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-700">
                <p className="font-semibold">Action Required: {job.actionRequired}</p>
                {job.actionDetail ? (
                  <p className="mt-0.5 break-words">{job.actionDetail}</p>
                ) : null}
              </div>
            ) : null}

            {job.screenshotPath ? (
              <p className="mt-2 text-xs text-zinc-400">
                Screenshot: <code className="rounded bg-zinc-200 px-1">{job.screenshotPath}</code>
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
