'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useMeta } from '@/lib/queries';

export function Shell({ children }: { children: ReactNode }) {
  const { data: meta, isError } = useMeta();
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-8">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:bg-ground focus:p-3"
      >
        Skip to content
      </a>
      <header className="flex min-h-16 items-center border-b border-rule">
        <Link href="/" className="text-lg font-semibold">
          {meta?.display_name ?? 'Start page'}
        </Link>
      </header>
      <main id="content" className="flex-1">
        {children}
      </main>
      <footer className="mt-16 border-t border-rule py-8 text-sm text-quiet">
        <h2 className="font-semibold text-ink">What to know about this demo</h2>
        {meta !== undefined && (
          <>
            <ul className="mt-2 grid list-disc gap-1 pl-5">
              {meta.disclosures.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
            <p className="mt-3">Market prices: {meta.market_price_credit}</p>
          </>
        )}
        {isError && <p className="mt-2">The disclosures could not be loaded. Reload the page to see them.</p>}
        <nav aria-label="Legal" className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/legal-notice" className="text-link underline">
            Legal notice (Impressum)
          </Link>
          <Link href="/privacy" className="text-link underline">
            Privacy notice (Datenschutz)
          </Link>
        </nav>
      </footer>
    </div>
  );
}
