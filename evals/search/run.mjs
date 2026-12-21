import { readFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const dataset = JSON.parse(await readFile(path.join(here, 'dataset.json'), 'utf8'))
const base = process.env.CMS_URL || 'http://localhost:3000'
let retrieval = { embedding: 'unknown', reranker: 'unknown' }

async function search(query, mode) {
  const url = new URL('/api/store/search', base)
  url.searchParams.set('q', query)
  url.searchParams.set('limit', '10')
  url.searchParams.set('mode', mode)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Search failed: ${response.status}`)
  const body = await response.json()
  retrieval = body.retrieval ?? retrieval
  return body.docs.map((doc) => ({
    slug: doc.slug,
    title: String(doc.title ?? '').toLowerCase(),
  }))
}

function matchesTitle(title, expectedTitles) {
  return expectedTitles.some((expected) => title.includes(expected.toLowerCase()))
}

function evaluate(results, expectedTitle) {
  const expectedTitles = Array.isArray(expectedTitle) ? expectedTitle : [expectedTitle]
  const top5 = results.slice(0, 5)
  const hitAt5 = top5.some((doc) => matchesTitle(doc.title, expectedTitles))
  const firstIndex = results.findIndex((doc) => matchesTitle(doc.title, expectedTitles))
  const reciprocalRank = firstIndex >= 0 ? 1 / (firstIndex + 1) : 0
  return { hitAt5: hitAt5 ? 1 : 0, reciprocalRank, top1: firstIndex === 0 ? 1 : 0 }
}

async function runMode(mode) {
  const rows = []
  for (const item of dataset) {
    const results = await search(item.query, mode)
    rows.push({ ...item, results, ...evaluate(results, item.expectedTitle) })
  }
  const average = (key, subset = rows) =>
    subset.length ? subset.reduce((sum, row) => sum + row[key], 0) / subset.length : 0
  const byCategory = {}
  for (const category of [...new Set(rows.map((row) => row.category))]) {
    const subset = rows.filter((row) => row.category === category)
    byCategory[category] = {
      queries: subset.length,
      recallAt5: Number(average('hitAt5', subset).toFixed(4)),
      mrr: Number(average('reciprocalRank', subset).toFixed(4)),
    }
  }
  return {
    mode,
    queries: rows.length,
    byCategory,
    recallAt5: Number(average('hitAt5').toFixed(4)),
    mrr: Number(average('reciprocalRank').toFixed(4)),
    top1: Number(average('top1').toFixed(4)),
    misses: rows.filter((row) => row.hitAt5 === 0).map((row) => row.query),
    rows,
  }
}

const hybrid = await runMode('hybrid')
const fts = await runMode('fts')
const result = {
  generatedAt: new Date().toISOString(),
  dataset: 'evals/search/dataset.json',
  // "local-hash" = offline lexical stand-in, not a semantic model. Taglish/paraphrase
  // categories need a real multilingual embedding model to pass.
  retrieval,
  queries: dataset.length,
  judgement:
    'case-insensitive expectedTitle substring (one or more accepted titles) in top-5 product title',
  hybrid: { recallAt5: hybrid.recallAt5, mrr: hybrid.mrr, top1: hybrid.top1, byCategory: hybrid.byCategory },
  fts: { recallAt5: fts.recallAt5, mrr: fts.mrr, top1: fts.top1, byCategory: fts.byCategory },
  details: { hybrid: hybrid.rows, fts: fts.rows },
}

const dir = path.join(root, 'evals/results')
await mkdir(dir, { recursive: true })
const stamp = result.generatedAt.replace(/[:.]/g, '-')
await writeFile(path.join(dir, `search-${stamp}.json`), JSON.stringify(result, null, 2))
await writeFile(path.join(dir, 'latest-search.json'), JSON.stringify(result, null, 2))

console.log(`Queries: ${dataset.length}`)
console.log(`Embedding: ${retrieval.embedding} · reranker: ${retrieval.reranker}`)
const table = {}
for (const [mode, run] of [['hybrid', hybrid], ['fts', fts]]) {
  table[`${mode} (all)`] = { recallAt5: run.recallAt5, mrr: run.mrr }
  for (const [category, m] of Object.entries(run.byCategory)) {
    table[`${mode} ${category}`] = { recallAt5: m.recallAt5, mrr: m.mrr }
  }
}
console.table(table)

// Regression gates on what the offline stack *can* do: core queries and typos.
const floor = { core: 0.95, typo: 0.75 }
// With a real embedding model plus query expansion (live run 2026-12-21: taglish 0.875,
// paraphrase 1.0, all 0.989) the semantic categories are gated too, with slack for noise.
const realModel = !String(retrieval.embedding).startsWith('local-hash')
if (realModel) Object.assign(floor, { taglish: 0.75, paraphrase: 0.875 })
const failures = Object.entries(floor).filter(
  ([category, min]) => (hybrid.byCategory[category]?.recallAt5 ?? 0) < min,
)
if (realModel && hybrid.recallAt5 < 0.95) failures.push(['all', 0.95])
if (failures.length) {
  console.error(`Search eval below floor: ${failures.map(([c, m]) => `${c} < ${m}`).join(', ')}`)
  process.exitCode = 1
}
if (hybrid.misses.length) console.log(`Hybrid misses: ${hybrid.misses.join(', ')}`)
if (fts.misses.length) console.log(`FTS misses: ${fts.misses.join(', ')}`)
