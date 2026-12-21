import { createRequire } from 'node:module'
import path from 'node:path'

import { expect, type Page } from '@playwright/test'

/**
 * axe-core 4.14.1 is already locked (via eslint-plugin-jsx-a11y). It's loaded from there
 * because any `pnpm add` is blocked by the 7-day release-age rule this week (D41, D81).
 * Swap to a direct `axe-core` devDependency once the window passes.
 */
function axeSource(): string {
  const fromCms = createRequire(path.resolve(__dirname, '../cms/package.json'))
  const fromA11yPlugin = createRequire(fromCms.resolve('eslint-plugin-jsx-a11y/package.json'))
  return fromA11yPlugin.resolve('axe-core/axe.min.js')
}

type Violation = { id: string; impact: string | null; help: string; nodes: Array<{ target: string[] }> }

/** WCAG 2.2 A/AA rules; serious and critical violations fail the test. */
export async function expectNoSeriousA11yViolations(page: Page, label: string, include?: string) {
  // Contrast is measured on rendered colours; wait for fade/zoom-in animations to finish.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await page.addScriptTag({ path: axeSource() })
  const violations: Violation[] = await page.evaluate(async (scope) => {
    const axe = (window as unknown as { axe: { run: (ctx: unknown, opts: unknown) => Promise<{ violations: Violation[] }> } }).axe
    // Decorative brand watermarks are exempt from contrast (WCAG 1.4.3 "logotypes" and
    // "pure decoration"); they're marked data-a11y-decorative and aria-hidden.
    const exclude = [['[data-a11y-decorative]']]
    const context = scope ? { include: [[scope]], exclude } : { exclude }
    const result = await axe.run(context, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    })
    return result.violations
  }, include ?? null)
  const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  const report = blocking.map((v) => `${v.impact} ${v.id}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`)
  expect(report, `${label}: accessibility violations`).toEqual([])
}
