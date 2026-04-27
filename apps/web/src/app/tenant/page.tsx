import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { formatDate, formatCurrency } from '@/lib/format';

export default async function TenantPortalPage() {
  const session = await getServerSession(authOptions);

  if (!session?.user?.email) {
    redirect('/login');
  }

  // Look up tenant by email — if no match, show access denied
  const tenant = await prisma.tenant.findFirst({
    where: { email: session.user.email },
    include: {
      leases: {
        where: {
          status: { in: ['ACTIVE', 'ENDING_SOON'] },
        },
        include: {
          property: true,
          unit: true,
          paymentSchedules: {
            orderBy: { dueDate: 'asc' },
            take: 3,
          },
        },
        orderBy: { startDate: 'desc' },
      },
    },
  });

  if (!tenant) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
        <div className="text-4xl mb-3">🔒</div>
        <h1 className="text-lg font-semibold text-amber-900">
          ไม่พบข้อมูลผู้เช่า / No tenant found
        </h1>
        <p className="mt-2 text-sm text-amber-700">
          อีเมล {session.user.email} ไม่ได้ลงทะเบียนเป็นผู้เช่าในระบบ
        </p>
        <p className="mt-1 text-xs text-amber-600">
          This email is not registered as a tenant. Please contact the property manager.
        </p>
      </div>
    );
  }

  const activeLease = tenant.leases[0];

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <div className="rounded-xl bg-white p-5 shadow-sm border border-gray-100">
        <h1 className="text-xl font-bold text-gray-900">
          สวัสดี{tenant.displayName ? `, ${tenant.displayName}` : ''}
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Welcome to your tenant portal
        </p>
      </div>

      {activeLease ? (
        <>
          {/* Lease Card */}
          <div className="rounded-xl bg-white p-5 shadow-sm border border-gray-100">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
                สัญญาเช่า / Lease
              </h2>
              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                activeLease.status === 'ENDING_SOON'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-green-100 text-green-800'
              }`}>
                {activeLease.status === 'ENDING_SOON' ? 'กำลังหมดสัญญา' : 'ใช้งานอยู่'}
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-sm text-gray-500">ทรัพย์สิน / Property</p>
                <p className="text-base font-medium text-gray-900">
                  {activeLease.property.propertyName}
                </p>
              </div>

              <div>
                <p className="text-sm text-gray-500">ยูนิต / Unit</p>
                <p className="text-base font-medium text-gray-900">
                  {activeLease.unit.unitCode}{activeLease.unit.unitName ? ` — ${activeLease.unit.unitName}` : ''}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-gray-100">
                <div>
                  <p className="text-sm text-gray-500">วันเริ่มสัญญา</p>
                  <p className="text-sm font-medium text-gray-900">
                    {formatDate(activeLease.startDate)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">วันสิ้นสุดสัญญา</p>
                  <p className={`text-sm font-medium ${activeLease.status === 'ENDING_SOON' ? 'text-amber-600' : 'text-gray-900'}`}>
                    {formatDate(activeLease.endDate)}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-gray-100">
                <p className="text-sm text-gray-500">ค่าเช่ารายเดือน / Monthly Rent</p>
                <p className="text-2xl font-bold text-indigo-600">
                  {formatCurrency(activeLease.rentAmount)}
                </p>
              </div>
            </div>
          </div>

          {/* Upcoming Payments */}
          {activeLease.paymentSchedules.length > 0 && (
            <div className="rounded-xl bg-white p-5 shadow-sm border border-gray-100">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">
                รายการชำระ / Upcoming Payments
              </h2>
              <div className="space-y-3">
                {activeLease.paymentSchedules.map((schedule) => {
                  const isOverdue = schedule.status === 'PENDING' && new Date(schedule.dueDate) < new Date();
                  const isPaid = schedule.status === 'PAID';
                  return (
                    <div
                      key={schedule.id}
                      className={`flex items-center justify-between rounded-lg p-3 ${
                        isPaid ? 'bg-green-50' : isOverdue ? 'bg-red-50' : 'bg-gray-50'
                      }`}
                    >
                      <div>
                        <p className={`text-sm font-medium ${
                          isPaid ? 'text-green-800' : isOverdue ? 'text-red-800' : 'text-gray-900'
                        }`}>
                          {formatDate(schedule.periodStart)} — {formatDate(schedule.periodEnd)}
                        </p>
                        <p className="text-xs text-gray-500">
                          กำหนดชำระ: {formatDate(schedule.dueDate)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className={`text-sm font-semibold ${
                          isPaid ? 'text-green-700' : isOverdue ? 'text-red-700' : 'text-gray-900'
                        }`}>
                          {formatCurrency(schedule.expectedAmount)}
                        </p>
                        <span className={`text-xs font-medium ${
                          isPaid ? 'text-green-600' : isOverdue ? 'text-red-600' : 'text-gray-500'
                        }`}>
                          {isPaid ? 'ชำระแล้ว' : isOverdue ? 'เลยกำหนด' : 'รอชำระ'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-xl bg-white p-5 shadow-sm border border-gray-100 text-center">
          <div className="text-3xl mb-2">📋</div>
          <p className="text-sm text-gray-600">
            ไม่มีสัญญาเช่าที่ใช้งานอยู่ / No active lease
          </p>
        </div>
      )}
    </div>
  );
}
