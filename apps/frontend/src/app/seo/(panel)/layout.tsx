'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  FileText,
  FolderOpen,
  ImageIcon,
  LayoutDashboard,
  MapPin,
  Menu,
  Newspaper,
  Package,
  Settings,
  Share2,
  X,
} from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { useSeo } from '@/components/seo/useSeo';
import { api } from '@/lib/api';

interface Me {
  staff: { name: string; role: string };
}

const NAV = [
  { href: '/seo', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/seo/landings', label: 'Landing pages', icon: FileText },
  { href: '/seo/pages', label: 'Marketing pages', icon: FolderOpen },
  { href: '/seo/blogs', label: 'Blogs', icon: Newspaper },
  { href: '/seo/products', label: 'Products', icon: Package },
  { href: '/seo/locations', label: 'Locations', icon: MapPin },
  { href: '/seo/media', label: 'Media library', icon: ImageIcon },
  { href: '/seo/analytics', label: 'SEO analytics', icon: BarChart3 },
  { href: '/seo/sitemap', label: 'Sitemap', icon: Share2 },
  { href: '/seo/settings', label: 'Settings', icon: Settings },
];

export default function SeoPanel({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  useSeo('/summary');
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    let live = true;
    api<Me>('/admin/auth/me')
      .then((d) => {
        if (!live) return;
        if (d.staff.role !== 'admin' && d.staff.role !== 'seo_manager') {
          router.replace('/seo/login');
          return;
        }
        setMe(d);
      })
      .catch(() => live && router.replace('/seo/login'));
    return () => {
      live = false;
    };
  }, [router]);

  async function logout() {
    await api('/admin/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/seo/login');
  }

  return (
    <div className="flex min-h-screen bg-surface">
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-hairline bg-navy text-white transition-all md:static ${
          open ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        } ${collapsed ? 'md:w-[72px]' : 'w-64 md:w-64'}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 p-4">
          <div className={collapsed ? 'hidden md:hidden' : 'block'}>
            <Logo size={28} variant="onDark" />
            <p className="mt-1.5 text-[11px] font-semibold tracking-wide text-on-navy uppercase">SEO Manager</p>
          </div>
          <button
            type="button"
            className="hidden rounded-lg p-2 text-on-navy hover:bg-white/10 md:inline-flex"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Menu size={18} />
          </button>
          <button
            type="button"
            className="rounded-lg p-2 text-on-navy hover:bg-white/10 md:hidden"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>
        <nav aria-label="SEO" className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-3">
          {NAV.map((n) => {
            const on = n.href === '/seo' ? path === '/seo' : path.startsWith(n.href);
            const Icon = n.icon;
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={on ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold no-underline transition-colors ${
                  on
                    ? 'bg-marigold text-ink hover:text-ink'
                    : 'text-on-navy hover:bg-white/10 hover:text-white'
                }`}
                title={n.label}
              >
                <Icon size={18} className="shrink-0" />
                <span className={collapsed ? 'md:hidden' : ''}>{n.label}</span>
              </Link>
            );
          })}
        </nav>
        {me && (
          <div className={`border-t border-white/10 p-4 text-sm ${collapsed ? 'md:hidden' : ''}`}>
            <p className="font-bold text-white">{me.staff.name}</p>
            <p className="text-on-navy capitalize">{me.staff.role.replace('_', ' ')}</p>
            <button type="button" onClick={logout} className="mt-3 font-semibold text-marigold">
              Log out
            </button>
          </div>
        )}
      </aside>
      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-ink/40 md:hidden"
          aria-label="Close overlay"
          onClick={() => setOpen(false)}
        />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-hairline bg-white px-4 py-3 md:hidden">
          <button
            type="button"
            className="rounded-lg border border-hairline p-2"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={18} />
          </button>
          <Logo size={26} />
          <span className="text-xs font-semibold tracking-wide text-muted uppercase">SEO</span>
        </header>
        <main id="main" className="min-w-0 flex-1 p-5 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
