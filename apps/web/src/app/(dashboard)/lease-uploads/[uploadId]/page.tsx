import Link from 'next/link';
import { notFound } from 'next/navigation';
import { finalizeLeaseUploadAction } from '@/lib/actions';
import { formatCurrency, formatDate, humanizeEnum, toDateInputValue } from '@/lib/format';
import type { LeaseExtractionResult } from '@/lib/lease-extraction';
import { billingCycleOptions, leaseStatusOptions, leaseTypeOptions, tenantTypeOptions } from '@/lib/options';
import { prisma } from '@/lib/prisma';
import { FormGrid, SelectField, TextAreaField, TextField } from '@/components/form-fields';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

function parseExtraction(raw?: string | null): LeaseExtractionResult | null {
  if (!raw) return null;

  try {
    return JSON.parse(raw) as LeaseExtractionResult;
  } catch {
    return null;
  }
}

export default async function LeaseUploadDetailPage({
  params,
}: {
  params: Promise<{ uploadId: string }>;
}) {
  const { uploadId } = await params;

  const [upload, properties, units, tenants] = await Promise.all([
    prisma.leaseUpload.findUnique({
      where: { id: uploadId },
      include: {
        property: true,
        unit: {
          include: {
            property: true,
          },
        },
        lease: true,
      },
    }),
    prisma.property.findMany({ orderBy: { propertyName: 'asc' } }),
    prisma.unit.findMany({
      include: {
        property: true,
      },
      orderBy: [{ property: { propertyName: 'asc' } }, { unitCode: 'asc' }],
    }),
    prisma.tenant.findMany({ orderBy: { legalName: 'asc' } }),
  ]);

  if (!upload) {
    notFound();
  }

  const finalizeAction = finalizeLeaseUploadAction.bind(null, upload.id);
  const extraction = parseExtraction(upload.extractedJson);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-600">Lease intake review</p>
          <h2 className="mt-2 text-2xl font-bold text-zinc-950">{upload.originalName}</h2>
          <p className="mt-1 text-sm text-zinc-500">
            {upload.property?.propertyName ?? 'Property not selected'}
            {upload.unit ? ` • ${upload.unit.unitName || upload.unit.unitCode}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge value={upload.status} />
          {upload.lease ? (
            <Link href={`/units/${upload.lease.unitId}`} className="rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
              Open saved lease unit
            </Link>
          ) : null}
          <Link href="/lease-uploads" className="rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
            Back to uploads
          </Link>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <SectionCard title="Extracted summary" subtitle="AI + fallback extraction results before saving to lease records.">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl bg-zinc-50 p-4">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Tenant</p>
              <p className="mt-2 text-base font-semibold text-zinc-950">{upload.extractedTenantName || '—'}</p>
            </div>
            <div className="rounded-2xl bg-zinc-50 p-4">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Lease dates</p>
              <p className="mt-2 text-base font-semibold text-zinc-950">
                {upload.extractedLeaseStart ? formatDate(upload.extractedLeaseStart) : '—'} → {upload.extractedLeaseEnd ? formatDate(upload.extractedLeaseEnd) : '—'}
              </p>
            </div>
            <div className="rounded-2xl bg-zinc-50 p-4">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Rent amount</p>
              <p className="mt-2 text-base font-semibold text-zinc-950">{formatCurrency(upload.extractedRentAmount)}</p>
            </div>
            <div className="rounded-2xl bg-zinc-50 p-4">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Due day / Deposit</p>
              <p className="mt-2 text-base font-semibold text-zinc-950">
                {upload.extractedDueDay ?? '—'} / {formatCurrency(upload.extractedDeposit)}
              </p>
            </div>
          </div>
          {upload.extractedNotes ? <p className="mt-4 text-sm text-zinc-600">{upload.extractedNotes}</p> : null}
          {extraction?.warnings?.length ? (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <p className="font-semibold">Extraction warnings</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {extraction.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {extraction?.diagnostics ? (
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-zinc-200 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-zinc-500">Text source</p>
                <p className="mt-2 text-sm font-semibold text-zinc-950">{humanizeEnum(extraction.diagnostics.rawTextMethod)}</p>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-zinc-500">AI mode</p>
                <p className="mt-2 text-sm font-semibold text-zinc-950">{humanizeEnum(extraction.diagnostics.aiMode)}</p>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-white p-4">
                <p className="text-xs uppercase tracking-wide text-zinc-500">Readable text length</p>
                <p className="mt-2 text-sm font-semibold text-zinc-950">{extraction.diagnostics.rawTextLength.toLocaleString()} chars</p>
              </div>
            </div>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-3">
            <a href={upload.fileUrl} target="_blank" rel="noreferrer" className="rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
              Open uploaded file
            </a>
            {upload.unit ? (
              <Link href={`/units/${upload.unit.id}`} className="rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
                Open linked unit
              </Link>
            ) : null}
          </div>
        </SectionCard>

        <SectionCard title="Review and save lease" subtitle="Confirm extracted fields, pick a unit, and create the lease + payment schedules.">
          <form action={finalizeAction} className="space-y-4">
            <FormGrid columns={2}>
              <label className="flex flex-col gap-2 text-sm font-medium text-zinc-700">
                <span>Property</span>
                <select name="propertyId" defaultValue={upload.propertyId ?? ''} className="rounded-xl border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-emerald-400">
                  <option value="">Select property</option>
                  {properties.map((property) => (
                    <option key={property.id} value={property.id}>
                      {property.propertyName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium text-zinc-700">
                <span>Unit</span>
                <select name="unitId" defaultValue={upload.unitId ?? ''} className="rounded-xl border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-emerald-400" required>
                  <option value="">Select unit</option>
                  {units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.property.propertyName} • {unit.unitName || unit.unitCode} • {humanizeEnum(unit.occupancyStatus)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-2 text-sm font-medium text-zinc-700">
                <span>Existing tenant</span>
                <select name="existingTenantId" defaultValue="" className="rounded-xl border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-emerald-400">
                  <option value="">Create new tenant from extracted data</option>
                  {tenants.map((tenant) => (
                    <option key={tenant.id} value={tenant.id}>
                      {tenant.legalName}
                    </option>
                  ))}
                </select>
              </label>
              <SelectField label="Tenant type" name="tenantType" options={tenantTypeOptions} defaultValue="INDIVIDUAL" />
              <TextField label="Tenant legal name" name="tenantLegalName" defaultValue={upload.extractedTenantName} placeholder="Tenant full name" required />
              <TextField label="Tenant display name" name="tenantDisplayName" defaultValue={upload.extractedTenantName} />
              <TextField label="Tenant phone" name="tenantPhone" placeholder="08x-xxx-xxxx" />
              <TextField label="Tenant email" name="tenantEmail" type="email" placeholder="tenant@example.com" />
              <TextField label="Start date" name="startDate" type="date" defaultValue={toDateInputValue(upload.extractedLeaseStart)} required />
              <TextField label="End date" name="endDate" type="date" defaultValue={toDateInputValue(upload.extractedLeaseEnd)} required />
              <TextField label="Signed date" name="signedDate" type="date" defaultValue={toDateInputValue(upload.extractedLeaseStart)} />
              <SelectField label="Lease type" name="leaseType" options={leaseTypeOptions} defaultValue="RESIDENTIAL" />
              <SelectField label="Lease status" name="status" options={leaseStatusOptions} defaultValue="ACTIVE" />
              <SelectField label="Billing cycle" name="billingCycle" options={billingCycleOptions} defaultValue="MONTHLY" />
              <TextField label="Rent amount" name="rentAmount" type="number" min={0} step="0.01" defaultValue={upload.extractedRentAmount} required />
              <TextField label="Security deposit" name="securityDepositAmount" type="number" min={0} step="0.01" defaultValue={upload.extractedDeposit} />
              <TextField label="Utility deposit" name="utilityDepositAmount" type="number" min={0} step="0.01" defaultValue={0} />
              <TextField label="Service fee" name="serviceFeeAmount" type="number" min={0} step="0.01" defaultValue={0} />
              <TextField label="Payment due day" name="paymentDueDay" type="number" min={1} step="1" defaultValue={upload.extractedDueDay ?? 1} required />
            </FormGrid>
            <TextAreaField label="Lease remarks / important notes" name="remarks" defaultValue={upload.extractedNotes} rows={5} />
            <SubmitButton label="Create lease from extraction" pendingLabel="Saving lease…" />
          </form>
        </SectionCard>
      </div>

      <SectionCard title="Extracted raw text" subtitle="Useful for manual correction when OCR/AI missed something.">
        <pre className="max-h-[480px] overflow-auto rounded-2xl bg-zinc-950 p-4 text-xs leading-6 whitespace-pre-wrap text-zinc-100">
          {upload.rawText || 'No raw text available.'}
        </pre>
      </SectionCard>
    </div>
  );
}
