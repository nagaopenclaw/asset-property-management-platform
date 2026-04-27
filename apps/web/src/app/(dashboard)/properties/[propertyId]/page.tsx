import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createUnitAction, updatePropertyAction } from '@/lib/actions';
import { formatCurrency, formatDate, humanizeEnum } from '@/lib/format';
import { listingStatusOptions, occupancyOptions, ownershipTypeOptions, propertyTypeOptions, unitTypeOptions } from '@/lib/options';
import { prisma } from '@/lib/prisma';
import { FormGrid, SelectField, TextAreaField, TextField } from '@/components/form-fields';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

export default async function PropertyDetailPage({
  params,
}: {
  params: Promise<{ propertyId: string }>;
}) {
  const { propertyId } = await params;

  const property = await prisma.property.findUnique({
    where: { id: propertyId },
    include: {
      units: {
        include: {
          leases: {
            include: {
              primaryTenant: true,
            },
            orderBy: { startDate: 'desc' },
            take: 3,
          },
          campaigns: {
            orderBy: { updatedAt: 'desc' },
            take: 1,
          },
        },
        orderBy: { unitCode: 'asc' },
      },
      uploads: {
        orderBy: { createdAt: 'desc' },
        take: 5,
      },
      campaigns: {
        orderBy: { updatedAt: 'desc' },
        take: 5,
      },
    },
  });

  if (!property) {
    notFound();
  }

  const updateAction = updatePropertyAction.bind(null, property.id);
  const createUnitBoundAction = createUnitAction.bind(null, property.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-600">Property workspace</p>
          <h2 className="mt-2 text-2xl font-bold text-zinc-950">{property.propertyName}</h2>
          <p className="mt-1 text-sm text-zinc-500">
            {property.propertyCode} • {[property.district, property.province].filter(Boolean).join(', ') || 'Location pending'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusBadge value={property.status} />
          <StatusBadge value={property.propertyType} />
          <Link href="/properties" className="rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
            Back to properties
          </Link>
        </div>
      </div>

      <SectionCard title="Edit property" subtitle="Update the core asset record and base listing context.">
        <form action={updateAction} className="space-y-4">
          <FormGrid columns={3}>
            <TextField label="Property code" name="propertyCode" defaultValue={property.propertyCode} required />
            <TextField label="Property name" name="propertyName" defaultValue={property.propertyName} required />
            <SelectField label="Property type" name="propertyType" options={propertyTypeOptions} defaultValue={property.propertyType} />
            <SelectField label="Ownership type" name="ownershipType" options={ownershipTypeOptions} defaultValue={property.ownershipType} />
            <TextField label="Title reference" name="titleReference" defaultValue={property.titleReference} />
            <TextField label="Usable area (sqm)" name="usableAreaSqm" type="number" min={0} step="0.01" defaultValue={property.usableAreaSqm} />
            <TextField label="Land area (sqm)" name="landAreaSqm" type="number" min={0} step="0.01" defaultValue={property.landAreaSqm} />
            <TextField label="Address line 1" name="addressLine1" defaultValue={property.addressLine1} />
            <TextField label="Address line 2" name="addressLine2" defaultValue={property.addressLine2} />
            <TextField label="Subdistrict" name="subdistrict" defaultValue={property.subdistrict} />
            <TextField label="District" name="district" defaultValue={property.district} />
            <TextField label="Province" name="province" defaultValue={property.province} />
            <TextField label="Postal code" name="postalCode" defaultValue={property.postalCode} />
            <TextField label="Default listing title" name="defaultListingTitle" defaultValue={property.defaultListingTitle} />
          </FormGrid>
          <TextAreaField label="Notes" name="notes" defaultValue={property.notes} rows={4} />
          <TextAreaField label="Default listing description" name="defaultListingDescription" defaultValue={property.defaultListingDescription} rows={5} />
          <SubmitButton label="Save property changes" pendingLabel="Saving property…" />
        </form>
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <SectionCard title="Add unit" subtitle="Create rentable inventory under this property.">
          <form action={createUnitBoundAction} className="space-y-4">
            <FormGrid columns={2}>
              <TextField label="Unit code" name="unitCode" placeholder="A-101" required />
              <TextField label="Unit name" name="unitName" placeholder="Studio 101 / Plot A" />
              <SelectField label="Unit type" name="unitType" options={unitTypeOptions} />
              <TextField label="Floor label" name="floorLabel" placeholder="Floor 10 / Ground" />
              <TextField label="Area (sqm)" name="areaSqm" type="number" min={0} step="0.01" />
              <TextField label="Market rent" name="marketRentAmount" type="number" min={0} step="0.01" />
              <TextField label="Minimum rent" name="minimumRentAmount" type="number" min={0} step="0.01" />
              <TextField label="Security deposit" name="securityDepositAmount" type="number" min={0} step="0.01" />
              <TextField label="Bedrooms" name="bedroomCount" type="number" min={0} step="1" />
              <TextField label="Bathrooms" name="bathroomCount" type="number" min={0} step="1" />
              <TextField label="Max occupancy" name="maxOccupancy" type="number" min={0} step="1" />
              <SelectField label="Occupancy status" name="occupancyStatus" options={occupancyOptions} defaultValue="VACANT" />
              <SelectField label="Listing status" name="listingStatus" options={listingStatusOptions} defaultValue="NOT_READY" />
              <TextField label="Vacancy reason" name="vacancyReason" placeholder="Lease expired / new inventory" />
            </FormGrid>
            <TextAreaField label="Internal notes" name="internalNotes" placeholder="Ops notes for this unit" rows={3} />
            <TextAreaField label="Public summary" name="publicSummary" placeholder="Short bilingual-ready summary for listings" rows={4} />
            <SubmitButton label="Create unit" pendingLabel="Creating unit…" />
          </form>
        </SectionCard>

        <SectionCard title="Units" subtitle="Occupancy, current lease signal, and Rent Finder readiness.">
          <div className="space-y-3">
            {property.units.length === 0 ? (
              <p className="text-sm text-zinc-500">No units yet. Add the first unit from the form.</p>
            ) : (
              property.units.map((unit) => {
                const latestLease = unit.leases[0];
                const latestCampaign = unit.campaigns[0];

                return (
                  <Link
                    key={unit.id}
                    href={`/units/${unit.id}`}
                    className="block rounded-2xl border border-zinc-200 p-4 transition hover:border-emerald-300 hover:bg-emerald-50/40"
                  >
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-zinc-950">
                          {unit.unitName || unit.unitCode} <span className="text-zinc-400">({unit.unitCode})</span>
                        </p>
                        <p className="mt-1 text-sm text-zinc-500">
                          {humanizeEnum(unit.unitType)} • Rent {formatCurrency(unit.marketRentAmount)} • Area {unit.areaSqm ? `${unit.areaSqm} sqm` : '—'}
                        </p>
                        {latestLease ? (
                          <p className="mt-1 text-sm text-zinc-500">
                            Latest lease: {latestLease.primaryTenant.legalName} • {formatDate(latestLease.startDate)} → {formatDate(latestLease.endDate)}
                          </p>
                        ) : (
                          <p className="mt-1 text-sm text-zinc-500">No lease attached yet.</p>
                        )}
                        {latestCampaign ? (
                          <p className="mt-1 text-sm text-zinc-500">Campaign: {latestCampaign.thaiHeadline ?? latestCampaign.englishHeadline ?? 'Rent Finder draft'}</p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge value={unit.occupancyStatus} />
                        <StatusBadge value={unit.listingStatus} />
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Recent lease uploads" subtitle="Lease intake linked to this property">
          <div className="space-y-3">
            {property.uploads.length === 0 ? (
              <p className="text-sm text-zinc-500">No lease uploads for this property yet.</p>
            ) : (
              property.uploads.map((upload) => (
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

        <SectionCard title="Recent Rent Finder campaigns" subtitle="Campaign activity for this property">
          <div className="space-y-3">
            {property.campaigns.length === 0 ? (
              <p className="text-sm text-zinc-500">No Rent Finder campaigns yet.</p>
            ) : (
              property.campaigns.map((campaign) => (
                <Link
                  key={campaign.id}
                  href={`/campaigns/${campaign.id}`}
                  className="block rounded-2xl border border-zinc-200 p-4 transition hover:border-emerald-300 hover:bg-emerald-50/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-zinc-950">{campaign.thaiHeadline ?? campaign.englishHeadline ?? 'Campaign draft'}</p>
                      <p className="mt-1 text-sm text-zinc-500">Target rent {formatCurrency(campaign.targetRentAmount)}</p>
                    </div>
                    <StatusBadge value={campaign.campaignStatus} />
                  </div>
                </Link>
              ))
            )}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
