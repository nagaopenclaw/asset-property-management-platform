import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  activateRentFinderModeAction,
  createLeaseAction,
  markSchedulePaidAction,
  refreshUnitDerivedStateAction,
  setUnitOccupancyAction,
} from '@/lib/actions';
import { dueSoon, formatCurrency, formatDate, formatDateTime, getScheduleDisplayStatus, humanizeEnum, toDateInputValue } from '@/lib/format';
import { ACTIVE_LEASE_STATUSES, billingCycleOptions, leaseStatusOptions, leaseTypeOptions, tenantTypeOptions } from '@/lib/options';
import { prisma } from '@/lib/prisma';
import { FormGrid, SelectField, TextAreaField, TextField } from '@/components/form-fields';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

function inferLeadPhone(contactMethod?: string | null, contactValue?: string | null) {
  const method = contactMethod?.toLowerCase() ?? '';
  const value = contactValue?.trim() ?? '';

  if (!value) return '';
  if (method.includes('phone') || method.includes('tel') || method.includes('โทร')) return value;
  return /^[0-9+()\-\s]{7,}$/.test(value) ? value : '';
}

function inferLeadEmail(contactMethod?: string | null, contactValue?: string | null) {
  const method = contactMethod?.toLowerCase() ?? '';
  const value = contactValue?.trim() ?? '';

  if (!value) return '';
  if (method.includes('line') || method.includes('facebook')) return '';
  if (method.includes('email')) return value;
  return value.includes('@') && value.includes('.') ? value : '';
}

function buildLeadTenantNotes(lead?: {
  contactMethod?: string | null;
  contactValue?: string | null;
  notes?: string | null;
  sourceChannel?: { channelName: string } | null;
  publication?: { channel?: { channelName: string } | null } | null;
} | null) {
  if (!lead) return '';

  return [
    lead.sourceChannel?.channelName ?? lead.publication?.channel?.channelName ? `Lead source: ${lead.sourceChannel?.channelName ?? lead.publication?.channel?.channelName}` : null,
    lead.contactMethod ? `Contact method: ${lead.contactMethod}` : null,
    lead.contactValue ? `Contact detail: ${lead.contactValue}` : null,
    lead.notes ? `Lead notes: ${lead.notes}` : null,
  ]
    .filter((value): value is string => Boolean(value))
    .join(' | ');
}

export default async function UnitDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ unitId: string }>;
  searchParams: Promise<{ leadId?: string }>;
}) {
  const { unitId } = await params;
  const { leadId: rawLeadId } = await searchParams;
  const today = new Date();

  const [unit, tenants, prefilledLead] = await Promise.all([
    prisma.unit.findUnique({
      where: { id: unitId },
      include: {
        property: true,
        leases: {
          include: {
            primaryTenant: true,
            paymentSchedules: true,
            payments: true,
          },
          orderBy: { startDate: 'desc' },
        },
        paymentSchedules: {
          include: {
            lease: {
              include: {
                primaryTenant: true,
              },
            },
            payment: true,
          },
          orderBy: [{ dueDate: 'asc' }],
        },
        campaigns: {
          include: {
            publications: {
              include: { channel: true },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { updatedAt: 'desc' },
        },
        statusHistory: {
          orderBy: { effectiveAt: 'desc' },
          take: 8,
        },
        uploads: {
          orderBy: { createdAt: 'desc' },
          take: 8,
        },
      },
    }),
    prisma.tenant.findMany({ orderBy: { legalName: 'asc' } }),
    rawLeadId
      ? prisma.campaignLead.findFirst({
          where: {
            id: rawLeadId,
            unitId,
          },
          include: {
            campaign: true,
            sourceChannel: true,
            publication: {
              include: {
                channel: true,
              },
            },
          },
        })
      : Promise.resolve(null),
  ]);

  if (!unit) {
    notFound();
  }

  const activeLease = unit.leases.find((lease) => ACTIVE_LEASE_STATUSES.includes(lease.status) && lease.endDate >= today);
  const openCampaign = unit.campaigns.find((campaign) => ['DRAFT', 'COPY_GENERATING', 'AWAITING_REVIEW', 'APPROVED', 'PUBLISHING', 'LIVE', 'PAUSED'].includes(campaign.campaignStatus));
  const paymentHistory = unit.leases
    .flatMap((lease) => lease.payments.map((payment) => ({ ...payment, lease })))
    .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());
  const prefilledLeadSource = prefilledLead?.sourceChannel?.channelName ?? prefilledLead?.publication?.channel.channelName ?? null;
  const prefilledLeadPhone = inferLeadPhone(prefilledLead?.contactMethod, prefilledLead?.contactValue);
  const prefilledLeadEmail = inferLeadEmail(prefilledLead?.contactMethod, prefilledLead?.contactValue);
  const prefilledLeadTenantNotes = buildLeadTenantNotes(prefilledLead);

  const createLeaseBoundAction = createLeaseAction.bind(null, unit.id);
  const markVacantAction = setUnitOccupancyAction.bind(null, unit.id, 'VACANT');
  const markOccupiedAction = setUnitOccupancyAction.bind(null, unit.id, 'OCCUPIED');
  const refreshDerivedStateAction = refreshUnitDerivedStateAction.bind(null, unit.id);
  const activateRentFinderAction = activateRentFinderModeAction.bind(null, unit.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-600">Unit workspace</p>
          <h2 className="mt-2 text-2xl font-bold text-zinc-950">
            {unit.unitName || unit.unitCode} <span className="text-zinc-400">({unit.unitCode})</span>
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            <Link href={`/properties/${unit.propertyId}`} className="font-medium text-zinc-700 hover:text-emerald-700">
              {unit.property.propertyName}
            </Link>
            {' • '}
            {humanizeEnum(unit.unitType)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge value={unit.occupancyStatus} />
          <StatusBadge value={unit.listingStatus} />
          {openCampaign ? (
            <Link href={`/campaigns/${openCampaign.id}`} className="rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
              Open campaign
            </Link>
          ) : null}
        </div>
      </div>

      <SectionCard title="Unit summary" subtitle="Current occupancy, price point, and automation readiness.">
        <div className="grid gap-4 lg:grid-cols-4">
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Market rent</p>
            <p className="mt-2 text-xl font-semibold text-zinc-950">{formatCurrency(unit.marketRentAmount)}</p>
          </div>
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Deposit</p>
            <p className="mt-2 text-xl font-semibold text-zinc-950">{formatCurrency(unit.securityDepositAmount)}</p>
          </div>
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Area</p>
            <p className="mt-2 text-xl font-semibold text-zinc-950">{unit.areaSqm ? `${unit.areaSqm} sqm` : '—'}</p>
          </div>
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Active lease</p>
            <p className="mt-2 text-xl font-semibold text-zinc-950">{activeLease ? activeLease.leaseCode : 'None'}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <form action={markVacantAction}>
            <SubmitButton label="Mark vacant" pendingLabel="Updating…" className="inline-flex items-center justify-center rounded-xl border border-zinc-200 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700" />
          </form>
          <form action={markOccupiedAction}>
            <SubmitButton label="Mark occupied" pendingLabel="Updating…" className="inline-flex items-center justify-center rounded-xl border border-zinc-200 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-blue-300 hover:text-blue-700" />
          </form>
          <form action={refreshDerivedStateAction}>
            <SubmitButton label="Refresh derived state" pendingLabel="Refreshing…" className="inline-flex items-center justify-center rounded-xl border border-zinc-200 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-violet-300 hover:text-violet-700" />
          </form>
          {!openCampaign ? (
            <form action={activateRentFinderAction}>
              <SubmitButton label="Activate Rent Finder Mode" pendingLabel="Generating listing…" />
            </form>
          ) : null}
        </div>
        {unit.publicSummary ? <p className="mt-4 text-sm text-zinc-600">{unit.publicSummary}</p> : null}
        {unit.internalNotes ? <p className="mt-2 text-sm text-zinc-500">Internal notes: {unit.internalNotes}</p> : null}
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <SectionCard id="create-lease-section" title="Create lease" subtitle="Attach a tenant and generate payment schedules for this unit.">
          {prefilledLead ? (
            <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              <p className="font-semibold">Lease conversion mode is active for {prefilledLead.contactName}.</p>
              <p className="mt-1">
                Source: {prefilledLeadSource ?? 'Unknown source'}
                {prefilledLead.contactMethod ? ` • ${prefilledLead.contactMethod}` : ''}
                {prefilledLead.contactValue ? ` • ${prefilledLead.contactValue}` : ''}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/campaigns/${prefilledLead.campaignId}`} className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-100">
                  Open source campaign
                </Link>
                <Link href={`/leads?status=NEW`} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
                  Back to leads inbox
                </Link>
              </div>
            </div>
          ) : null}
          <form action={createLeaseBoundAction} className="space-y-4">
            {prefilledLead ? <input type="hidden" name="leadId" value={prefilledLead.id} /> : null}
            <FormGrid columns={2}>
              <label className="flex flex-col gap-2 text-sm font-medium text-zinc-700">
                <span>Existing tenant</span>
                <select name="existingTenantId" defaultValue="" className="rounded-xl border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-emerald-400">
                  <option value="">Create new tenant from form</option>
                  {tenants.map((tenant) => (
                    <option key={tenant.id} value={tenant.id}>
                      {tenant.legalName}
                    </option>
                  ))}
                </select>
              </label>
              <SelectField label="Tenant type" name="tenantType" options={tenantTypeOptions} defaultValue="INDIVIDUAL" />
              <TextField label="Tenant legal name" name="tenantLegalName" defaultValue={prefilledLead?.contactName} placeholder="Required if not selecting existing tenant" />
              <TextField label="Tenant display name" name="tenantDisplayName" defaultValue={prefilledLead?.contactName} placeholder="Nickname / brand" />
              <TextField label="Tenant phone" name="tenantPhone" defaultValue={prefilledLeadPhone} placeholder="08x-xxx-xxxx" />
              <TextField label="Tenant email" name="tenantEmail" defaultValue={prefilledLeadEmail} placeholder="tenant@example.com" />
              <TextField label="Lease code" name="leaseCode" placeholder="Auto-generate if blank" />
              <SelectField label="Lease type" name="leaseType" options={leaseTypeOptions} defaultValue="RESIDENTIAL" />
              <SelectField label="Lease status" name="status" options={leaseStatusOptions} defaultValue="ACTIVE" />
              <SelectField label="Billing cycle" name="billingCycle" options={billingCycleOptions} defaultValue="MONTHLY" />
              <TextField label="Start date" name="startDate" type="date" defaultValue={toDateInputValue(new Date())} required />
              <TextField label="End date" name="endDate" type="date" required />
              <TextField label="Signed date" name="signedDate" type="date" defaultValue={toDateInputValue(new Date())} />
              <TextField label="Handover date" name="handoverDate" type="date" />
              <TextField label="Rent amount" name="rentAmount" type="number" min={0} step="0.01" defaultValue={unit.marketRentAmount} required />
              <TextField label="Service fee" name="serviceFeeAmount" type="number" min={0} step="0.01" defaultValue={0} />
              <TextField label="Security deposit" name="securityDepositAmount" type="number" min={0} step="0.01" defaultValue={unit.securityDepositAmount} />
              <TextField label="Utility deposit" name="utilityDepositAmount" type="number" min={0} step="0.01" defaultValue={0} />
              <TextField label="Payment due day" name="paymentDueDay" type="number" min={1} step="1" defaultValue={1} required />
            </FormGrid>
            <TextAreaField label="Tenant notes" name="tenantNotes" defaultValue={prefilledLeadTenantNotes} placeholder="Internal tenant notes and source context" rows={3} />
            <TextAreaField label="Lease remarks" name="remarks" defaultValue={prefilledLead?.notes} placeholder="Special clauses, notice period, payment notes" rows={4} />
            <SubmitButton label={prefilledLead ? 'Create lease + convert lead' : 'Create lease + schedules'} pendingLabel="Creating lease…" />
          </form>
        </SectionCard>

        <SectionCard title="Lease history" subtitle="Current and past contracts for this unit.">
          <div className="space-y-3">
            {unit.leases.length === 0 ? (
              <p className="text-sm text-zinc-500">No lease has been recorded for this unit yet.</p>
            ) : (
              unit.leases.map((lease) => (
                <div key={lease.id} className="rounded-2xl border border-zinc-200 p-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-zinc-950">{lease.leaseCode}</p>
                      <p className="mt-1 text-sm text-zinc-500">{lease.primaryTenant.legalName}</p>
                      <p className="mt-1 text-sm text-zinc-500">
                        {formatDate(lease.startDate)} → {formatDate(lease.endDate)} • Rent {formatCurrency(lease.rentAmount)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge value={lease.status} />
                      <StatusBadge value={lease.billingCycle} />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard title="Payment schedules" subtitle="Upcoming rent, overdue items, and payment actions.">
          <div className="space-y-3">
            {unit.paymentSchedules.length === 0 ? (
              <p className="text-sm text-zinc-500">Payment schedules will appear after a lease is created.</p>
            ) : (
              unit.paymentSchedules.map((schedule) => (
                <div key={schedule.id} className="rounded-2xl border border-zinc-200 p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-zinc-950">
                        Installment {schedule.installmentNo} • {schedule.lease.primaryTenant.legalName}
                      </p>
                      <p className="mt-1 text-sm text-zinc-500">
                        {formatDate(schedule.periodStart)} → {formatDate(schedule.periodEnd)}
                      </p>
                      <p className="mt-1 text-sm text-zinc-500">
                        Due {formatDate(schedule.dueDate)} • {formatCurrency(schedule.expectedAmount)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge value={getScheduleDisplayStatus(schedule.dueDate, schedule.status)} />
                      {dueSoon(schedule.dueDate) && schedule.status !== 'PAID' ? <StatusBadge value="DUE_SOON" /> : null}
                    </div>
                  </div>
                  {!schedule.paymentId && schedule.status !== 'PAID' ? (
                    <form action={markSchedulePaidAction.bind(null, schedule.id)} className="mt-4 flex flex-wrap items-center gap-3">
                      <input type="hidden" name="paymentMethod" value="bank_transfer" />
                      <input type="hidden" name="receivedAt" value={new Date().toISOString().slice(0, 10)} />
                      <input
                        name="referenceNo"
                        placeholder="Reference / slip no."
                        className="rounded-xl border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-emerald-400"
                      />
                      <SubmitButton label="Mark as paid" pendingLabel="Recording payment…" className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50" />
                    </form>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </SectionCard>

        <SectionCard title="Payment history" subtitle="Recorded receipts attached to this unit's leases.">
          <div className="space-y-3">
            {paymentHistory.length === 0 ? (
              <p className="text-sm text-zinc-500">No payment has been recorded yet.</p>
            ) : (
              paymentHistory.map((payment) => (
                <div key={payment.id} className="rounded-2xl border border-zinc-200 p-4">
                  <p className="text-sm font-semibold text-zinc-950">{formatCurrency(payment.amount)}</p>
                  <p className="mt-1 text-sm text-zinc-500">Received {formatDateTime(payment.receivedAt)}</p>
                  <p className="mt-1 text-sm text-zinc-500">Lease {payment.lease.leaseCode} • {payment.paymentMethod}</p>
                  {payment.referenceNo ? <p className="mt-1 text-sm text-zinc-500">Ref: {payment.referenceNo}</p> : null}
                </div>
              ))
            )}
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Rent Finder campaigns" subtitle="Listing generation and publication payloads for this unit.">
          <div className="space-y-3">
            {unit.campaigns.length === 0 ? (
              <p className="text-sm text-zinc-500">No campaign yet. Activate Rent Finder Mode when the unit is vacant.</p>
            ) : (
              unit.campaigns.map((campaign) => (
                <Link
                  key={campaign.id}
                  href={`/campaigns/${campaign.id}`}
                  className="block rounded-2xl border border-zinc-200 p-4 transition hover:border-emerald-300 hover:bg-emerald-50/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-zinc-950">{campaign.thaiHeadline ?? campaign.englishHeadline ?? 'Campaign draft'}</p>
                      <p className="mt-1 text-sm text-zinc-500">{campaign.publications.length} publication payloads prepared</p>
                    </div>
                    <StatusBadge value={campaign.campaignStatus} />
                  </div>
                </Link>
              ))
            )}
          </div>
        </SectionCard>

        <SectionCard title="Lease uploads + AI extraction" subtitle="Uploaded contracts and extraction review artifacts.">
          <div className="space-y-3">
            <Link href="/lease-uploads" className="inline-flex rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
              New upload
            </Link>
            {unit.uploads.length === 0 ? (
              <p className="text-sm text-zinc-500">No lease files linked to this unit yet.</p>
            ) : (
              unit.uploads.map((upload) => (
                <Link
                  key={upload.id}
                  href={`/lease-uploads/${upload.id}`}
                  className="block rounded-2xl border border-zinc-200 p-4 transition hover:border-emerald-300 hover:bg-emerald-50/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-zinc-950">{upload.originalName}</p>
                      <p className="mt-1 text-sm text-zinc-500">Uploaded {formatDate(upload.createdAt)}</p>
                    </div>
                    <StatusBadge value={upload.status} />
                  </div>
                </Link>
              ))
            )}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Occupancy history" subtitle="System-derived and manual status transitions for this unit.">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-zinc-500">
              <tr>
                <th className="pb-3 font-medium">Effective at</th>
                <th className="pb-3 font-medium">Occupancy</th>
                <th className="pb-3 font-medium">Listing</th>
                <th className="pb-3 font-medium">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {unit.statusHistory.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-4 text-zinc-500">
                    No history entries yet.
                  </td>
                </tr>
              ) : (
                unit.statusHistory.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-3 text-zinc-600">{formatDateTime(entry.effectiveAt)}</td>
                    <td className="py-3 text-zinc-600">
                      {entry.previousOccupancy ? `${humanizeEnum(entry.previousOccupancy)} → ` : ''}
                      {humanizeEnum(entry.newOccupancy)}
                    </td>
                    <td className="py-3 text-zinc-600">
                      {entry.previousListing ? `${humanizeEnum(entry.previousListing)} → ` : ''}
                      {humanizeEnum(entry.newListing)}
                    </td>
                    <td className="py-3 text-zinc-600">{entry.changeReason ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
