import Link from 'next/link';
import { createTenantAction } from '@/lib/actions';
import { formatCurrency, formatDate } from '@/lib/format';
import { tenantTypeOptions } from '@/lib/options';
import { prisma } from '@/lib/prisma';
import { FormGrid, SelectField, TextAreaField, TextField } from '@/components/form-fields';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

export default async function TenantsPage() {
  const tenants = await prisma.tenant.findMany({
    include: {
      leases: { include: { unit: { include: { property: true } } }, orderBy: { startDate: 'desc' } },
      payments: { orderBy: { receivedAt: 'desc' } },
    },
    orderBy: { updatedAt: 'desc' },
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Tenants</h1>
        <p className="mt-1 text-sm text-slate-500">ผู้เช่า — ข้อมูล สัญญา และประวัติการชำระ</p>
      </div>

      <SectionCard title="Create Tenant" subtitle="เพิ่มข้อมูลผู้เช่าสำหรับผูกกับสัญญา">
        <form action={createTenantAction} className="space-y-4">
          <FormGrid columns={2}>
            <SelectField label="Tenant type" name="tenantType" options={tenantTypeOptions} defaultValue="INDIVIDUAL" />
            <TextField label="Legal name" name="legalName" placeholder="Tenant full name / company" required />
            <TextField label="Display name" name="displayName" placeholder="Nickname / trade name" />
            <TextField label="Primary phone" name="primaryPhone" placeholder="08x-xxx-xxxx" />
            <TextField label="Email" name="email" type="email" placeholder="tenant@example.com" />
          </FormGrid>
          <TextAreaField label="Notes" name="notes" placeholder="KYC, billing, or relationship notes" rows={4} />
          <SubmitButton label="Create tenant" pendingLabel="Creating tenant…" />
        </form>
      </SectionCard>

      <SectionCard title="Tenant Directory" subtitle={`ทั้งหมด ${tenants.length} ผู้เช่า`}>
        <div className="grid gap-4 sm:grid-cols-2">
          {tenants.length === 0 ? (
            <div className="text-center py-12 rounded-lg border border-dashed border-slate-300">
              <svg className="mx-auto h-10 w-10 text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" /></svg>
              <p className="mt-3 text-sm text-slate-500">No tenants yet. Create the first tenant above.</p>
            </div>
          ) : (
            tenants.map((tenant) => {
              const latestLease = tenant.leases[0];
              const totalPayments = tenant.payments.reduce((sum, p) => sum + p.amount, 0);
              return (
                <div key={tenant.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-slate-900">{tenant.legalName}</p>
                      <p className="mt-0.5 text-sm text-slate-500">{tenant.displayName || tenant.email || tenant.primaryPhone || 'No contact details'}</p>
                    </div>
                    <StatusBadge value={tenant.tenantType} />
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-3">
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-center">
                      <p className="text-xs text-slate-500">Leases</p>
                      <p className="text-lg font-bold text-slate-900">{tenant.leases.length}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-center">
                      <p className="text-xs text-slate-500">Payments</p>
                      <p className="text-lg font-bold text-slate-900">{tenant.payments.length}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-center">
                      <p className="text-xs text-slate-500">Received</p>
                      <p className="text-lg font-bold text-slate-900">{formatCurrency(totalPayments)}</p>
                    </div>
                  </div>
                  {latestLease ? (
                    <div className="mt-4 rounded-lg border border-slate-100 px-3 py-2">
                      <p className="text-xs font-medium uppercase tracking-wider text-slate-400">Latest lease</p>
                      <Link href={`/units/${latestLease.unitId}`} className="mt-1 block text-sm font-medium text-slate-900 hover:text-sky-600">
                        {latestLease.unit.property.propertyName}{latestLease.unit.unitName ? ` • ${latestLease.unit.unitName}` : ` • ${latestLease.unit.unitCode}`}
                      </Link>
                      <p className="text-xs text-slate-500">{formatDate(latestLease.startDate)} → {formatDate(latestLease.endDate)}</p>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </SectionCard>
    </div>
  );
}
