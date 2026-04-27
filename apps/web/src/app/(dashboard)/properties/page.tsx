import Link from 'next/link';
import { createPropertyAction } from '@/lib/actions';
import { formatCurrency, humanizeEnum } from '@/lib/format';
import { ownershipTypeOptions, propertyTypeOptions } from '@/lib/options';
import { prisma } from '@/lib/prisma';
import { FormGrid, SelectField, TextAreaField, TextField } from '@/components/form-fields';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

export default async function PropertiesPage() {
  const properties = await prisma.property.findMany({
    include: { units: true },
    orderBy: [{ updatedAt: 'desc' }, { propertyName: 'asc' }],
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Properties</h1>
        <p className="mt-1 text-sm text-slate-500">ทรัพย์สิน — ที่ดิน อาคาร อสังหาริมทรัพย์ทั้งหมด</p>
      </div>

      <SectionCard title="Create Property" subtitle="เพิ่มที่ดิน อาคาร หรืออสังหาริมทรัพย์">
        <form action={createPropertyAction} className="space-y-4">
          <FormGrid columns={3}>
            <TextField label="Property code" name="propertyCode" placeholder="NP-001" required />
            <TextField label="Property name" name="propertyName" placeholder="Naka Residence Rama 9" required />
            <SelectField label="Property type" name="propertyType" options={propertyTypeOptions} />
            <SelectField label="Ownership type" name="ownershipType" options={ownershipTypeOptions} />
            <TextField label="Title reference" name="titleReference" placeholder="Chanote / deed reference" />
            <TextField label="Usable area (sqm)" name="usableAreaSqm" type="number" min={0} step="0.01" />
            <TextField label="Land area (sqm)" name="landAreaSqm" type="number" min={0} step="0.01" />
            <TextField label="District" name="district" placeholder="วัฒนา" />
            <TextField label="Province" name="province" placeholder="กรุงเทพมหานคร" />
            <TextField label="Postal code" name="postalCode" placeholder="10110" />
            <TextField label="Default listing title" name="defaultListingTitle" placeholder="บ้านพร้อมเช่า ใกล้รถไฟฟ้า" />
            <TextField label="Address line 1" name="addressLine1" placeholder="Full street address" />
          </FormGrid>
          <TextAreaField label="Notes" name="notes" placeholder="Important ownership, access, or maintenance notes" rows={4} />
          <TextAreaField label="Default listing description" name="defaultListingDescription" placeholder="Base description for Rent Finder generation" rows={4} />
          <SubmitButton label="Create property" pendingLabel="Creating property…" />
        </form>
      </SectionCard>

      <SectionCard title="Portfolio" subtitle={`ทั้งหมด ${properties.length} ทรัพย์สิน`}>
        <div className="grid gap-4 sm:grid-cols-2">
          {properties.length === 0 ? (
            <div className="text-center py-12 rounded-lg border border-dashed border-slate-300">
              <svg className="mx-auto h-10 w-10 text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" /></svg>
              <p className="mt-3 text-sm text-slate-500">No properties yet. Create the first asset above.</p>
            </div>
          ) : (
            properties.map((property) => {
              const occupiedCount = property.units.filter((u) => u.occupancyStatus === 'OCCUPIED').length;
              const vacantCount = property.units.filter((u) => u.occupancyStatus === 'VACANT').length;
              const indicativeRent = property.units.reduce((sum, u) => sum + (u.marketRentAmount ?? 0), 0);

              return (
                <Link key={property.id} href={`/properties/${property.id}`} className="block rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200 hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-slate-900">{property.propertyName}</p>
                      <p className="mt-0.5 text-sm text-slate-500">{property.propertyCode} • {humanizeEnum(property.propertyType)}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{[property.district, property.province].filter(Boolean).join(', ') || 'Location pending'}</p>
                    </div>
                    <StatusBadge value={property.status} />
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-3">
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-center">
                      <p className="text-xs text-slate-500">Units</p>
                      <p className="text-lg font-bold text-slate-900">{property.units.length}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-center">
                      <p className="text-xs text-slate-500">Occ / Vac</p>
                      <p className="text-lg font-bold text-slate-900">{occupiedCount} / {vacantCount}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-center">
                      <p className="text-xs text-slate-500">Rent</p>
                      <p className="text-lg font-bold text-slate-900">{formatCurrency(indicativeRent)}</p>
                    </div>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </SectionCard>
    </div>
  );
}
