import Image from 'next/image';
import Link from 'next/link';
import logoDefault from '@/assets/logo.png';
import logoOnDark from '@/assets/logo-on-dark.png';
import markDefault from '@/assets/logo-mark.png';
import markOnDark from '@/assets/logo-mark-on-dark.png';

export interface LogoProps {
  /** Target height in pixels on desktop/tablet screens. */
  size?: number;
  /** Use `onDark` when rendered on dark navy backgrounds (e.g. footer, SEO sidebar). */
  variant?: 'default' | 'onDark';
  /** Render only the coin-stack growth emblem (e.g. collapsed sidebars). */
  markOnly?: boolean;
  href?: string;
  className?: string;
}

export function Logo({
  size = 38,
  variant = 'default',
  markOnly = false,
  href = '/',
  className = '',
}: LogoProps) {
  const asset = markOnly
    ? variant === 'onDark'
      ? markOnDark
      : markDefault
    : variant === 'onDark'
      ? logoOnDark
      : logoDefault;

  const width = Math.round((size * asset.width) / asset.height);

  return (
    <Link
      href={href}
      className={`inline-flex shrink-0 items-center no-underline ${className}`.trim()}
      aria-label="DeepFinServ home"
    >
      <Image
        src={asset}
        alt="DeepFinServ"
        width={width}
        height={size}
        priority
        unoptimized
        className={markOnly ? 'block h-auto object-contain' : 'block h-auto max-w-[154px] object-contain sm:max-w-none'}
      />
    </Link>
  );
}
