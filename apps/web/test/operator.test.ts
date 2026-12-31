import { describe, expect, it } from 'vitest';
import { readOperator } from '../src/lib/operator.js';

const details = {
  OPERATOR_NAME: ' Example Person ',
  OPERATOR_ADDRESS: 'Example Street 1 | 12345 Example Town| Germany |',
  OPERATOR_EMAIL: 'contact@example.org',
};

describe('operator details', () => {
  it('splits the address into lines', () => {
    expect(readOperator({ ...details, OPERATOR_ADDRESS: 'Example Town, Germany' })?.address).toEqual([
      'Example Town, Germany',
    ]);
    expect(readOperator(details)).toEqual({
      name: 'Example Person',
      address: ['Example Street 1', '12345 Example Town', 'Germany'],
      email: 'contact@example.org',
    });
  });

  it.each(Object.keys(details))('stops a production build without %s', (missing) => {
    const env = { ...details, [missing]: ' ' };
    expect(readOperator(env)).toBeUndefined();
    expect(() => readOperator({ ...env, VERCEL_ENV: 'production' })).toThrow('OPERATOR_NAME');
  });
});
