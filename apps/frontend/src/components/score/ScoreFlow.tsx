'use client';

import Link from 'next/link';

/**
 * Online CIBIL / Experian fetching is currently paused pending a licensed bureau contract.
 * Keeps the section non-deceptive and directs visitors to compare loan offers without hard enquiries.
 */
export function ScoreFlow() {
  return (
    <div className="a-up d2 max-w-[500px] min-w-0 flex-[1_1_420px] rounded-[32px] bg-white/60 p-2">
      <div className="flex flex-col gap-4 rounded-[26px] bg-white p-7 text-center">
        <h2 className="m-0 font-display text-[23px] font-bold tracking-[-0.5px]">
          Credit Score Check Paused
        </h2>
        <p className="m-0 text-sm leading-relaxed text-muted">
          Online credit score report fetching (CIBIL / Experian) is temporarily disabled. You can still check
          and compare your loan offers directly without any impact on your credit score.
        </p>
        <Link href="/apply" className="btn btn-green min-h-[50px] text-base justify-center">
          Compare Loan Offers
        </Link>
      </div>
    </div>
  );
}
