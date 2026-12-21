#!/usr/bin/env node
// Lighthouse gate (prompt K). Runs a pinned Lighthouse against the *production* storefront
// build (vite preview) and fails if a category drops below its floor.
// Usage: BASE_URL=http://localhost:5174 node scripts/quality/lighthouse.mjs
// Chrome: CHROME_PATH, else Lighthouse finds an installed Chrome.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const LIGHTHOUSE = 'lighthouse@13.6.0' // pinned; ≥7 days old (D7)
const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:5174').replace(/\/$/, '')
const OUT_DIR = process.env.LH_OUT ?? 'test-results/lighthouse'
const PAGES = { home: '/', product: '/product/wool-blend-throw-38', about: '/about', checkout: '/checkout' }
// Performance is recorded, gated loosely: CI runners and laptops vary a lot.
export const FLOORS = { performance: 0.6, accessibility: 0.95, 'best-practices': 0.9, seo: 0.9 }

function audit(name, url) {
  const output = path.join(OUT_DIR, `${name}.json`)
  const chromeFlags = '--headless=new --no-sandbox --disable-dev-shm-usage'
  execFileSync(
    'npx',
    ['--yes', LIGHTHOUSE, url, '--quiet', '--preset=desktop', '--output=json', `--output-path=${output}`,
      `--chrome-flags=${chromeFlags}`, `--only-categories=${Object.keys(FLOORS).join(',')}`],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  )
  const report = JSON.parse(readFileSync(output, 'utf8'))
  return Object.fromEntries(Object.keys(FLOORS).map((key) => [key, report.categories[key].score]))
}

// Checkout is noindex on purpose, so "is-crawlable" fails there by design.
const NOT_GATED = { checkout: ['seo'] }

export function failures(results, floors = FLOORS) {
  return Object.entries(results).flatMap(([page, scores]) =>
    Object.entries(floors)
      .filter(([key]) => !(NOT_GATED[page] ?? []).includes(key))
      .filter(([key, floor]) => (scores[key] ?? 0) < floor)
      .map(([key, floor]) => `${page} ${key} ${scores[key]} < ${floor}`),
  )
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true })
  const results = {}
  for (const [name, route] of Object.entries(PAGES)) results[name] = audit(name, `${BASE_URL}${route}`)
  const summary = { tool: LIGHTHOUSE, preset: 'desktop', baseUrl: BASE_URL, date: new Date().toISOString(), floors: FLOORS, results }
  writeFileSync(path.join(OUT_DIR, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
  console.table(results)
  const failed = failures(results)
  if (failed.length) {
    console.error(`Lighthouse gate failed:\n  ${failed.join('\n  ')}`)
    process.exit(1)
  }
  console.log('Lighthouse gate passed')
}

if (import.meta.url === `file://${process.argv[1]}`) main()
