import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypescript from 'eslint-config-next/typescript'

const config = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      // Known debt: tighten to 5 after the endpoint handlers are split.
      complexity: ['error', 15],
      'max-lines-per-function': ['error', { max: 100, skipBlankLines: true, skipComments: true }],
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/components/Dashboard.tsx'],
    rules: {
      // Known debt: extract stat cards and tables.
      'max-lines-per-function': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ['src/channels/**/*.ts'],
    rules: {
      // Known debt: split event parsing from conversation persistence.
      complexity: ['error', 35],
      'max-lines-per-function': ['error', { max: 150, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ['src/search/**/*.ts', 'src/endpoints/commerceEndpoints.ts'],
    rules: {
      // Known debt: split filter parsing and ranking.
      complexity: ['error', 25],
    },
  },
  {
    files: ['src/commerce/**/*.ts'],
    rules: {
      // Known debt: split checkout into quote, order, and payment modules.
      complexity: ['error', 35],
      'max-lines-per-function': ['error', { max: 180, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    ignores: [
      '.next/',
      'src/payload-types.ts',
      'src/app/(payload)/admin/importMap.js',
      'src/migrations/',
    ],
  },
]

export default config
