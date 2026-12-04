import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'SEO | DeepFinServ',
  robots: { index: false, follow: false },
};

export default function SeoRootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
