import Link from 'next/link';
import { DEMOS } from '@/lib/demos';

export default function StartPage() {
  return (
    <div className="py-12 sm:py-16">
      <title>Electricity bill check</title>
      <h1 className="max-w-3xl text-4xl leading-tight font-semibold text-balance sm:text-5xl">
        See what is behind an electricity bill, and what it cannot prove
      </h1>
      <p className="mt-5 max-w-2xl text-lg text-quiet">
        Each bill is recomputed from quarter-hour readings and market prices, then compared with the
        invoice. Choose a synthetic household to look at.
      </p>
      <ul className="mt-10 border-t border-rule">
        {DEMOS.map((demo) => (
          <li key={demo.slug} className="border-b border-rule">
            <Link href={`/demos/${demo.slug}`} className="group block py-6 hover:bg-panel">
              <span className="text-2xl font-semibold text-link group-hover:underline">{demo.name}</span>
              <span className="mt-1 block">{demo.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
