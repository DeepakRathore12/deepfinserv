import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { NotFoundBody } from '@/components/layout/NotFoundBody';

/** Root 404 (outside the site layout group). */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="bg-surface">
        <NotFoundBody />
      </main>
      <SiteFooter withCta={false} />
    </>
  );
}
