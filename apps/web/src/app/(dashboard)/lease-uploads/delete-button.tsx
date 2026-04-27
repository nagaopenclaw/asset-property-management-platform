'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function DeleteUploadButton({ uploadId }: { uploadId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleDelete() {
    if (!confirm('Delete this upload and its file?')) return;
    setLoading(true);
    try {
      const res = await fetch('/api/lease-uploads', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadId }),
      });
      const data = await res.json();
      if (data.success) {
        router.refresh();
      } else {
        alert(data.error || 'Delete failed');
      }
    } catch {
      alert('Delete failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      onClick={handleDelete}
      disabled={loading}
      className="rounded-md px-2 py-1 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
      title="Delete upload"
    >
      {loading ? '...' : '🗑'}
    </button>
  );
}
