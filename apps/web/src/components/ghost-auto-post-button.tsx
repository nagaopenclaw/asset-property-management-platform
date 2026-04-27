'use client';

import { useFormStatus } from 'react-dom';
import { submitGhostOperatorJobAction } from '@/lib/actions';

function GhostPostButton({ channelName }: { channelName: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex items-center justify-center rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 transition hover:border-violet-400 hover:bg-violet-100 disabled:opacity-50 disabled:cursor-not-allowed"
      title={`Auto-post ${channelName} listing via Ghost Operator headless browser`}
    >
      {pending ? (
        <>
          <span className="mr-1.5 inline-block h-3 w-3 animate-spin rounded-full border-2 border-violet-300 border-t-violet-700" />
          Dispatching...
        </>
      ) : (
        <>
          <span className="mr-1.5">👻</span>
          Auto-Post via Ghost
        </>
      )}
    </button>
  );
}

export function GhostAutoPostButton({
  campaignId,
  publicationId,
  channelCode,
  channelName,
}: {
  campaignId: string;
  publicationId: string;
  channelCode: string;
  channelName: string;
}) {
  return (
    <form action={submitGhostOperatorJobAction}>
      <input type="hidden" name="campaignId" value={campaignId} />
      <input type="hidden" name="publicationId" value={publicationId} />
      <input type="hidden" name="platform" value={channelCode} />
      <GhostPostButton channelName={channelName} />
    </form>
  );
}
