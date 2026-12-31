export interface Operator {
  name: string;
  address: string[];
  email: string;
}

/**
 * Who runs the site. The details come from the host's settings, because this repository
 * is public. A production build stops without them, so the pages never go online without a contact.
 */
export function readOperator(env: Record<string, string | undefined>): Operator | undefined {
  const name = env['OPERATOR_NAME']?.trim() ?? '';
  const email = env['OPERATOR_EMAIL']?.trim() ?? '';
  const address = (env['OPERATOR_ADDRESS'] ?? '')
    .split('|')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (name !== '' && email !== '' && address.length > 0) return { name, address, email };
  if (env['VERCEL_ENV'] === 'production') {
    throw new Error('Set OPERATOR_NAME, OPERATOR_ADDRESS and OPERATOR_EMAIL. See docs/deployment.md.');
  }
  return undefined;
}
