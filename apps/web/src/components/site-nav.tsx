import Link from 'next/link';

const links = [
  { href: '/', label: 'Dashboard' },
  { href: '/properties', label: 'Properties' },
  { href: '/tenants', label: 'Tenants' },
  { href: '/payments', label: 'Payments' },
  { href: '/maintenance', label: 'Maintenance' },
  { href: '/lease-uploads', label: 'Lease Intake + AI' },
  { href: '/campaigns', label: 'Campaigns' },
  { href: '/leads', label: 'Leads Inbox' },
  { href: '/listings', label: 'Website Listings' },
];

export function SiteNav() {
  return (
    <nav className="flex flex-wrap gap-2">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="rounded-full border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
