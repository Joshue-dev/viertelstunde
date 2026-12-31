import type { ReactNode } from 'react';
import { readOperator } from '@/lib/operator';

export function TextPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid max-w-2xl gap-10 py-12 sm:py-16">
      <title>{title}</title>
      <h1 className="text-4xl leading-tight font-semibold text-balance">{title}</h1>
      {children}
    </div>
  );
}

export function TextSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function OperatorDetails() {
  const operator = readOperator(process.env);
  if (operator === undefined) return <p>This copy of the site has no operator details. It is not the public site.</p>;
  return (
    <address className="grid gap-3 not-italic">
      <p>
        {[operator.name, ...operator.address].map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </p>
      <p>
        Email:{' '}
        <a href={`mailto:${operator.email}`} className="text-link underline">
          {operator.email}
        </a>
      </p>
    </address>
  );
}
