/** The demos on the start page. Each slug is a published demo tenant in the API. */
export const DEMOS = [
  {
    slug: 'berlin',
    name: 'Berlin household',
    summary: 'Every reading is final, and both invoices match the recomputed bill.',
  },
  {
    slug: 'munich',
    name: 'Munich household',
    summary: 'Some readings are preliminary or missing, and the invoices do not match.',
  },
] as const;

export function demoName(slug: string): string {
  return DEMOS.find((demo) => demo.slug === slug)?.name ?? slug;
}
