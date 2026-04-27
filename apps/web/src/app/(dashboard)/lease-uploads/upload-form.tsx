'use client';

import { useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createLeaseUploadAction } from '@/lib/actions';

function SubmitBtn({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700 disabled:opacity-50"
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

export function LeaseUploadForm({
  properties,
  units,
}: {
  properties: { id: string; propertyName: string }[];
  units: { id: string; property: { propertyName: string }; unitName: string | null; unitCode: string }[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
          <button onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">✕</button>
        </div>
      )}
      <form
        action={async (formData: FormData) => {
          setError(null);
          try {
            const result = await createLeaseUploadAction(formData);
            if (result && 'error' in result && result.error) {
              setError(result.error);
              return;
            }
            if (result && 'success' in result && result.success && result.id) {
              router.push(`/lease-uploads/${result.id}`);
            }
          } catch (err) {
            setError(`Upload failed: ${String(err)}`);
          }
        }}
        className="space-y-4"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Property (optional)</span>
            <select name="propertyId" defaultValue="" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-400">
              <option value="">Select property</option>
              {properties.map((p) => <option key={p.id} value={p.id}>{p.propertyName}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Unit (optional)</span>
            <select name="unitId" defaultValue="" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-400">
              <option value="">Select unit</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.property.propertyName} • {u.unitName || u.unitCode}</option>)}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Lease file</span>
          <input type="file" name="file" required accept=".pdf,image/*,.txt,.md,.json" className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none file:mr-3 file:rounded-md file:border-0 file:bg-sky-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-sky-700 focus:border-sky-400" />
        </label>
        <SubmitBtn label="Upload + extract" pendingLabel="Extracting…" />
      </form>
    </div>
  );
}
