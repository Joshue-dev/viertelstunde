import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/.next/**', '**/next-env.d.ts', '**/playwright-report/**', '**/test-results/**', '**/coverage/**', 'packages/db/src/generated/**'] },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: { allowDefaultProject: ['neon.ts'], defaultProject: 'tsconfig.base.json' } } },
    rules: {
      // Nest modules are empty classes with a decorator.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  { files: ['apps/web/src/**/*.{ts,tsx}'], extends: [reactHooks.configs.flat.recommended] },
  {
    // The engine is pure: no framework, database, network, clock, environment or LLM.
    files: ['packages/engine/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              // Allowlist: files inside src, decimal.js, and hashing from node:crypto.
              regex: '^(?!\\./|decimal\\.js$|node:crypto$)',
              message: 'The engine may import only its own files, decimal.js and node:crypto.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        'process',
        'fetch',
        'WebSocket',
        'performance',
        'setTimeout',
        'setInterval',
        'require',
        'globalThis',
        { name: 'parseFloat', message: 'Use decimal.js for values.' },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression', message: 'No dynamic imports in the engine.' },
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'The engine has no clock. Pass the time in.',
        },
        { selector: "CallExpression[callee.name='Date']", message: 'The engine has no clock.' },
        {
          selector: "MemberExpression[object.name='Date'][property.name='now']",
          message: 'The engine has no clock. Pass the time in.',
        },
        {
          selector: "MemberExpression[object.name='Math'][property.name='random']",
          message: 'The engine must be deterministic.',
        },
        {
          selector: "CallExpression[callee.name='Number']",
          message: 'Use decimal.js for values.',
        },
      ],
    },
  },
);
