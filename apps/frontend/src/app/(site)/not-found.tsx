import { SiteFooter } from '@/components/layout/SiteFooter';
import { NotFoundBody } from '@/components/layout/NotFoundBody';

/**
 * Used when a (site) page calls notFound().
 * Site layout already renders SiteHeader — do not render it again.
 */
export default function SiteNotFound() {
  return (
    <>
      <div className="bg-surface">
        <NotFoundBody />
      </div>
      <SiteFooter withCta={false} />
    </>
  );
}
