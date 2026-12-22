import React from 'react'

import { budgetStatus, MAX_MONTHLY_USD, type BudgetStatus } from '../search/aiLedger'

const LABELS: Record<string, string> = {
  chat: 'Shop assistant',
  search: 'Search',
  indexing: 'Preparing products for search',
}

const usd = (value: number) => `$${value.toFixed(value > 0 && value < 0.1 ? 4 : 2)}`

type Styles = { card: React.CSSProperties; heading: React.CSSProperties; canEdit: boolean }

export default async function AiBudgetCard({ card, heading, canEdit }: Styles) {
  let status: BudgetStatus
  try {
    status = await budgetStatus()
  } catch {
    return (
      <section style={card}>
        <div style={heading}>AI spending this month</div>
        <p>The AI counter can’t be read, so AI features are off. The shop still works.</p>
      </section>
    )
  }
  const { spentUsd, limitUsd, features } = status
  const used = limitUsd > 0 ? Math.min(100, (spentUsd / limitUsd) * 100) : 100
  const stopped = spentUsd >= limitUsd
  return (
    <section style={card}>
      <div style={heading}>AI spending this month</div>
      <div style={{ fontSize: '28px', fontWeight: 700 }}>
        {usd(spentUsd)} of {usd(limitUsd)}
      </div>
      <div
        role="progressbar"
        aria-label="AI budget used"
        aria-valuenow={Math.round(used)}
        aria-valuemin={0}
        aria-valuemax={100}
        style={{ height: '8px', margin: '12px 0', background: 'var(--theme-elevation-100)' }}
      >
        <div
          style={{
            height: '100%',
            width: `${used}%`,
            background: used >= 80 ? 'var(--theme-error-500)' : 'var(--theme-success-500)',
          }}
        />
      </div>
      <p>
        {stopped
          ? 'The budget is used up. The assistant is off, and search matches words only, until next month or until you raise the budget.'
          : 'When this runs out, the assistant turns off and search matches words only. Browsing and checkout keep working.'}
      </p>
      {features.map((row) => (
        <div key={row.feature} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
          <span>
            {LABELS[row.feature] ?? row.feature} ({row.calls} AI calls)
          </span>
          <strong>{usd(row.costUsd)}</strong>
        </div>
      ))}
      {canEdit && (
        <form action="/api/store/ai-budget" method="post" style={{ display: 'flex', gap: '12px', marginTop: '16px' }}>
          <label>
            Monthly budget in US dollars{' '}
            <input
              type="number"
              name="monthlyLimitUsd"
              min={0}
              max={MAX_MONTHLY_USD}
              step="0.01"
              defaultValue={limitUsd}
              required
              style={{ width: '96px', padding: '6px' }}
            />
          </label>
          <button type="submit">Save budget</button>
        </form>
      )}
    </section>
  )
}
