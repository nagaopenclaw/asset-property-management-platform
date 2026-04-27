import { CopyButton } from '@/components/copy-button';
import type { PublicationReadiness } from '@/lib/publication-helper';

type PublicationPackViewerProps = {
  readiness: PublicationReadiness;
  channelName: string;
};

export function PublicationPackViewer({ readiness, channelName }: PublicationPackViewerProps) {
  const hasHeadline = Boolean(readiness.headline.trim());
  const hasCaption = Boolean(readiness.caption.trim());
  const hasCta = Boolean(readiness.callToAction.trim());

  return (
    <div className="space-y-4">
      {/* Readiness score */}
      <div className={`rounded-2xl border p-4 ${readiness.isReady ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-zinc-500">Posting readiness</p>
            <p className="mt-1 text-sm font-semibold text-zinc-950">
              {readiness.isReady
                ? 'All required fields present — ready to post'
                : readiness.missingFields.length > 0
                  ? `${readiness.missingFields.length} required field${readiness.missingFields.length > 1 ? 's' : ''} missing`
                  : 'Warnings need review before posting'}
            </p>
          </div>
          <span
            className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
              readiness.isReady
                ? 'border border-emerald-200 bg-white text-emerald-700'
                : 'border border-amber-200 bg-white text-amber-700'
            }`}
          >
            {readiness.isReady ? 'READY' : 'REVIEW'}
          </span>
        </div>

        {readiness.missingFields.length > 0 ? (
          <div className="mt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-rose-600">Missing required fields</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {readiness.missingFields.map((field) => (
                <span key={field} className="inline-flex rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-700">
                  {field}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {readiness.warnings.length > 0 ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-white/70 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Warnings</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-amber-800">
              {readiness.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {/* Headline */}
      {hasHeadline ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Headline</p>
            <CopyButton text={readiness.headline} label="Copy headline" />
          </div>
          <p className="mt-2 text-lg font-semibold text-zinc-950">{readiness.headline}</p>
        </div>
      ) : null}

      {/* Caption / Body */}
      {hasCaption ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Caption / Body</p>
            <CopyButton text={readiness.caption} label="Copy caption" />
          </div>
          <pre className="mt-2 whitespace-pre-wrap rounded-2xl bg-zinc-950 p-4 text-sm leading-7 text-zinc-100">
            {readiness.caption}
          </pre>
        </div>
      ) : null}

      {/* Call to Action */}
      {hasCta ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Call to action</p>
            <CopyButton text={readiness.callToAction} label="Copy CTA" />
          </div>
          <p className="mt-2 text-sm font-medium text-zinc-900">{readiness.callToAction}</p>
        </div>
      ) : null}

      {/* Full posting pack */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-zinc-950">Full posting pack</p>
            <p className="text-xs text-zinc-500">Complete formatted text for {channelName}</p>
          </div>
          <CopyButton text={readiness.postingPackText} label="Copy full pack" />
        </div>
        <pre className="mt-3 max-h-[480px] overflow-auto whitespace-pre-wrap rounded-2xl bg-zinc-950 p-4 text-xs leading-6 text-zinc-100">
          {readiness.postingPackText}
        </pre>
      </div>

      {/* Platform link */}
      {readiness.platformUrl ? (
        <a
          href={readiness.platformUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700"
        >
          Open platform guide
        </a>
      ) : null}
    </div>
  );
}
