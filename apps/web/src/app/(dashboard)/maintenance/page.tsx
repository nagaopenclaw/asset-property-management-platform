import Link from 'next/link';
import { MaintenanceRequestStatus } from '@prisma/client';
import { formatDateTime, humanizeEnum } from '@/lib/format';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';
import { listMaintenanceRequests } from '@/lib/maintenance-data';
import { updateMaintenanceRequestStatusAction } from '@/lib/maintenance-actions';

const maintenanceStatuses = Object.values(MaintenanceRequestStatus);

export default async function MaintenancePage() {
  const requests = await listMaintenanceRequests();

  const pendingCount = requests.filter((request) => request.status === 'PENDING').length;
  const inProgressCount = requests.filter((request) => request.status === 'IN_PROGRESS').length;
  const resolvedCount = requests.filter((request) => request.status === 'RESOLVED').length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Maintenance Requests</h1>
        <p className="mt-1 text-sm text-slate-500">พอร์ทัลแจ้งซ่อมสำหรับผู้เช่า — ติดตามงานซ่อม จัดลำดับความสำคัญ และอัปเดตสถานะ</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Total tickets</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{requests.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Pending / In Progress</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{pendingCount} / {inProgressCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">Resolved</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{resolvedCount}</p>
        </div>
      </div>

      <SectionCard title="Maintenance Queue" subtitle={`ทั้งหมด ${requests.length} รายการ`}>
        {requests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-600">No maintenance requests yet.</p>
            <p className="mt-1 text-sm text-slate-500">Once tenants start submitting repair issues, they will appear here for triage.</p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Ticket</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Updated</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.map((request) => (
                    <tr key={request.id} className="align-top">
                      <td className="px-4 py-4">
                        <div className="space-y-1">
                          <p className="font-semibold text-slate-900">{request.title}</p>
                          <p className="max-w-xl whitespace-pre-wrap text-slate-500">{request.description}</p>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <div className="space-y-1 text-slate-600">
                          <p className="font-medium text-slate-900">{request.property.propertyName}</p>
                          <p>{request.unit.unitName ? `${request.unit.unitName} • ${request.unit.unitCode}` : request.unit.unitCode}</p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            <Link href={`/properties/${request.property.id}`} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-sky-200">Property</Link>
                            <Link href={`/units/${request.unit.id}`} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-sky-200">Unit</Link>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4"><StatusBadge value={request.priority} /></td>
                      <td className="px-4 py-4"><StatusBadge value={request.status} /></td>
                      <td className="px-4 py-4 text-slate-500">{formatDateTime(request.updatedAt)}</td>
                      <td className="px-4 py-4">
                        <form action={updateMaintenanceRequestStatusAction} className="flex min-w-[220px] items-center gap-2">
                          <input type="hidden" name="requestId" value={request.id} />
                          <select
                            name="status"
                            defaultValue={request.status}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                          >
                            {maintenanceStatuses.map((status) => (
                              <option key={status} value={status}>
                                {humanizeEnum(status)}
                              </option>
                            ))}
                          </select>
                          <SubmitButton label="Save" pendingLabel="Saving…" className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500" />
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-4 lg:hidden">
              {requests.map((request) => (
                <div key={request.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-base font-semibold text-slate-900">{request.title}</p>
                      <p className="mt-1 text-sm text-slate-500">{request.property.propertyName}</p>
                      <p className="text-sm text-slate-500">{request.unit.unitName ? `${request.unit.unitName} • ${request.unit.unitCode}` : request.unit.unitCode}</p>
                    </div>
                    <div className="flex gap-2">
                      <StatusBadge value={request.priority} />
                      <StatusBadge value={request.status} />
                    </div>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600">{request.description}</p>
                  <p className="mt-3 text-xs text-slate-400">Updated {formatDateTime(request.updatedAt)}</p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/properties/${request.property.id}`} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-sky-200">Property</Link>
                    <Link href={`/units/${request.unit.id}`} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-sky-200">Unit</Link>
                  </div>

                  <form action={updateMaintenanceRequestStatusAction} className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <input type="hidden" name="requestId" value={request.id} />
                    <select
                      name="status"
                      defaultValue={request.status}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                    >
                      {maintenanceStatuses.map((status) => (
                        <option key={status} value={status}>
                          {humanizeEnum(status)}
                        </option>
                      ))}
                    </select>
                    <SubmitButton label="Update status" pendingLabel="Updating…" className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500" />
                  </form>
                </div>
              ))}
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}
