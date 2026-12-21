// Augment *this package's* vitest with the jest-dom matchers. The augmentation shipped in
// '@testing-library/jest-dom/vitest' does `declare module 'vitest'` from inside the pnpm
// virtual store, where 'vitest' resolves to whichever of the workspace's two vitest
// instances (client vs cms differ by @types/node) pnpm hoisted. When that was cms's copy,
// `tsc -b` in client failed with "toHaveAttribute does not exist on Assertion" (flaky CI).
import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers'

/* eslint-disable @typescript-eslint/no-empty-object-type -- declaration merging */
declare module 'vitest' {
  interface Assertion<T = unknown> extends TestingLibraryMatchers<unknown, T> {}
  interface AsymmetricMatchersContaining extends TestingLibraryMatchers<unknown, unknown> {}
}
