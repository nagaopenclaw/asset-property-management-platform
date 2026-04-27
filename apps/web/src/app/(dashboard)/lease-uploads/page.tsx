import Link from 'next/link';
import { formatDateTime } from '@/lib/format';
import type { LeaseExtractionResult } from '@/lib/lease-extraction';
import { prisma } from '@/lib/prisma';
import { rerunLeaseUploadOcrAction } from '@/lib/actions';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { LeaseUploadForm } from './upload-form';
import { DeleteUploadButton } from './delete-button';

function parseExtraction(raw?: string | null): LeaseExtractionResult | null {
  if (!raw) return null;
  try { return JSON.parse(raw) as LeaseExtractionResult; } catch { return null; }
}

export default async function LeaseUploadsPage() {
  const [properties, units, uploads] = await Promise.all([
    prisma.property.findMany({ orderBy: { propertyName: 'asc' } }),
    prisma.unit.findMany({ include: { property: true }, orderBy: [{ property: { propertyName: 'asc' } }, { unitCode: 'asc' }] }),
    prisma.leaseUpload.findMany({ include: { property: true, unit: true, lease: true }, orderBy: { createdAt: 'desc' }, take: 30 }),
  ]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Lease Intake</h1>
        <p className="mt-1 text-sm text-slate-500">สัญญาเช่า — อัปโหลด ดึงข้อมูลด้วย AI และบันทึก</p>
      </div>

      <SectionCard title="Upload + AI Extraction" subtitle="อัปโหลดสัญญาเช่า (PDF / รูปภาพ) ระบบจะดึงข้อมูลสำคัญอัตโนมัติ">
        <LeaseUploadForm properties={properties} units={units} />
      </SectionCard>

      <SectionCard title="Recent Uploads" subtitle={`ทั้งหมด ${uploads.length} รายการ`}>
        <div className="space-y-3">
          {uploads.length === 0 ? (
            <p className="text-sm text-slate-500">No uploads yet.</p>
          ) : (
            uploads.map((upload) => {
              const extraction = parseExtraction(upload.extractedJson);
              const aiMode = extraction?.diagnostics?.aiMode?.toLowerCase?.() ?? '';
              const shouldShowRerun =
                upload.status === 'UPLOADED' ||
                upload.status === 'FAILED' ||
                aiMode === 'unavailable' ||
                aiMode === 'failed' ||
                (!upload.rawText && upload.mimeType?.toLowerCase().includes('pdf'));

              return (
                <div key={upload.id} className="rounded-lg border border-slate-100 px-4 py-3 transition hover:border-sky-200 hover:bg-sky-50/30">
                  <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                    <Link href={`/lease-uploads/${upload.id}`} className="block min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900">{upload.originalName}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{upload.property?.propertyName ?? 'No property'}{upload.unit ? ` • ${upload.unit.unitName || upload.unit.unitCode}` : ''}</p>
                      <p className="text-xs text-slate-400">Uploaded {formatDateTime(upload.createdAt)}</p>
                      {upload.extractedTenantName ? <p className="mt-1 text-xs text-slate-600">Extracted tenant: {upload.extractedTenantName}</p> : null}
                      {extraction?.warnings?.length ? <p className="text-xs text-amber-600">{extraction.warnings.length} warnings</p> : null}
                    </Link>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge value={upload.status} />
                      {upload.leaseId ? <StatusBadge value="LEASE_SAVED" /> : null}
                      {shouldShowRerun ? (
                        <form action={rerunLeaseUploadOcrAction}>
                          <input type="hidden" name="uploadId" value={upload.id} />
                          <button
                            type="submit"
                            className="rounded-md border border-sky-200 bg-white px-2 py-1 text-xs font-medium text-sky-700 transition hover:bg-sky-50"
                            title="Re-run OCR"
                          >
                            Re-run OCR
                          </button>
                        </form>
                      ) : null}
                      <DeleteUploadButton uploadId={upload.id} />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </SectionCard>
    </div>
  );
}
