import { useEffect, useState } from 'react'
import { ChevronDown, HelpCircle } from 'lucide-react'

import { cmsFetch } from '../lib/cms'

type Faq = { id: number; question: string; answer: unknown; category: string; sortOrder?: number }

const TOPICS: Array<{ id: string; label: string }> = [
  { id: 'shipping', label: 'Shipping' },
  { id: 'returns', label: 'Returns & refunds' },
  { id: 'payment', label: 'Payments' },
  { id: 'general', label: 'Orders & contact' },
  { id: 'product', label: 'Products & care' },
  { id: 'account', label: 'Account & privacy' },
]

type Node = { text?: string; children?: Node[] }

function plain(node: unknown): string {
  if (!node || typeof node !== 'object') return ''
  const wrapper = node as { root?: unknown }
  if (wrapper.root) return plain(wrapper.root)
  const n = node as Node
  if (typeof n.text === 'string') return n.text
  return (n.children ?? []).map(plain).filter(Boolean).join(' ')
}

export default function FAQ() {
  const [faqs, setFaqs] = useState<Faq[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    cmsFetch<{ docs: Faq[] }>('/api/faqs', {
      query: { where: JSON.stringify({ published: { equals: true } }), sort: 'sortOrder', limit: 200, depth: 0 },
    })
      .then((result) => {
        setFaqs(result.docs)
        setState('ready')
      })
      .catch(() => setState('error'))
  }, [])

  useEffect(() => {
    if (state === 'ready' && window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
    }
  }, [state])

  return (
    <div className="max-w-[1400px] mx-auto px-6 py-12">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <HelpCircle className="w-8 h-8" />
          <h1 className="text-4xl font-bold uppercase tracking-tighter">FAQ</h1>
        </div>
        <p className="text-muted-foreground">Shipping, returns, payments and more</p>
      </div>

      {state === 'loading' && <p className="text-muted-foreground">Loading…</p>}
      {state === 'error' && <p className="text-muted-foreground">We could not load the FAQ right now. Please try again later.</p>}
      <div className="max-w-2xl space-y-10">
        {TOPICS.map((topic) => {
          const items = faqs.filter((faq) => faq.category === topic.id)
          if (items.length === 0) return null
          return (
            <section key={topic.id} id={topic.id}>
              <h2 className="text-xl font-bold uppercase tracking-tight mb-3">{topic.label}</h2>
              <div className="divide-y border-y">
                {items.map((faq) => (
                  <details key={faq.id} className="group py-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                      {faq.question}
                      <ChevronDown className="w-4 h-4 shrink-0 transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="mt-2 text-muted-foreground leading-relaxed">{plain(faq.answer)}</p>
                  </details>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
