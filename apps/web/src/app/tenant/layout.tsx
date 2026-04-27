import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Asset Brain — Tenant Portal',
  description: 'พอร์ทัลผู้เช่า — ดูสัญญา ชำระเงิน แจ้งซ่อม',
};

export default function TenantLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Top bar */}
      <header className="sticky top-0 z-50 border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              AB
            </div>
            <span className="text-sm font-semibold text-gray-900">Asset Brain</span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
              ผู้เช่า
            </span>
          </div>
          <form action="/api/auth/signout" method="POST">
            <button
              type="submit"
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-700 transition-colors"
            >
              ออกจากระบบ
            </button>
          </form>
        </div>
      </header>

      {/* Content — mobile-first, max-w for readability */}
      <main className="mx-auto max-w-lg px-4 py-6">
        {children}
      </main>
    </div>
  );
}
