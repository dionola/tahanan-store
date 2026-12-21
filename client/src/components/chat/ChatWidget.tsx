import { useEffect, useRef, useState } from 'react'
import { Loader2, MessageCircle, Send, X } from 'lucide-react'

import { useCart } from '../../contexts/CartContext'
import { ChatError, ChatSessionExpired, startChatSession, streamChat, type ChatCards, type Citation } from '../../services/chat'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { ConfirmCard } from './ConfirmCard'
import { OrderCard } from './OrderCard'
import { citationLabel, dropRepeatedSentences, stripStrayAsterisks } from './chatText'
import { ProductCards } from './ProductCard'

type Message = {
  role: 'user' | 'assistant'
  text: string
  citations?: Citation[]
  handoff?: boolean
  cards?: ChatCards
}

/** **bold** only; everything else stays plain text (no HTML is ever injected). */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
        part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
          <strong key={index}>{part.slice(2, -2)}</strong>
        ) : (
          <span key={index}>{stripStrayAsterisks(part)}</span>
        ),
      )}
    </>
  )
}

const BULLET = /^\s*([-*•]|\d+\.)\s+/

function MessageText({ text }: { text: string }) {
  const lines = dropRepeatedSentences(text).split('\n').filter((line) => line.trim() !== '')
  return (
    <div className="space-y-1">
      {lines.map((line, index) =>
        BULLET.test(line) ? (
          <p key={index} className="pl-3 -indent-3 before:content-['•_']">
            <Inline text={line.replace(BULLET, '')} />
          </p>
        ) : (
          <p key={index}>
            <Inline text={line.replace(/^#{1,6}\s+/, '')} />
          </p>
        ),
      )}
    </div>
  )
}

function uniqueCitations(citations: Citation[]) {
  const seen = new Set<string>()
  return citations.filter((citation) => {
    const label = citationLabel(citation)
    if (seen.has(label)) return false
    seen.add(label)
    return true
  })
}

export function ChatWidget() {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: 'Hi! I can help you find a product, check shipping, or look up an order. What are you looking for?',
    },
  ])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorTrace, setErrorTrace] = useState<string | undefined>(undefined)
  const identity = useRef<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const { refreshCart } = useCart()

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' })
  }, [messages, streaming, open])

  const updateLast = (patch: Partial<Message>) =>
    setMessages((current) => {
      const next = [...current]
      next[next.length - 1] = { ...next[next.length - 1], ...patch }
      return next
    })

  const ask = async (text: string, onDelta: (delta: string) => void) => {
    identity.current ??= await startChatSession()
    await streamChat(text, identity.current, {
      onDelta,
      onCitations: (citations) => updateLast({ citations }),
      onCards: (cards) => updateLast({ cards }),
      onDone: (done) => {
        updateLast({ citations: done.citations, handoff: done.handoff })
        if (done.cartChanged) void refreshCart()
      },
    })
  }

  const send = (event: React.FormEvent) => {
    event.preventDefault()
    void sendText(input)
  }

  const sendText = async (raw: string) => {
    const text = raw.trim()
    if (!text || streaming) return
    setInput('')
    setError(null)
    setMessages((current) => [
      ...current,
      { role: 'user', text },
      { role: 'assistant', text: '' },
    ])
    setStreaming(true)
    let answer = ''
    const onDelta = (delta: string) => {
      answer += delta
      updateLast({ text: answer })
    }
    try {
      try {
        await ask(text, onDelta)
      } catch (err) {
        if (!(err instanceof ChatSessionExpired)) throw err
        identity.current = null // token expired (2 h): get a fresh one and retry once
        await ask(text, onDelta)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant unavailable')
      setErrorTrace(err instanceof ChatError ? err.traceId : undefined)
    } finally {
      setStreaming(false)
    }
  }

  return (
    <>
      {open && (
        <div className="fixed inset-x-0 bottom-0 z-[60] flex h-[85vh] w-full flex-col border border-border bg-background shadow-xl sm:inset-x-auto sm:bottom-24 sm:right-4 sm:h-[70vh] sm:max-h-[640px] sm:w-[400px]">
          <header className="flex shrink-0 items-center justify-between border-b border-border p-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest">shopping assistant</p>
              <p className="text-[10px] text-muted-foreground">English · Taglish · Tagalog</p>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close chat">
              <X className="w-4 h-4" />
            </button>
          </header>
          <div role="log" aria-live="polite" aria-label="Conversation" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`text-xs leading-relaxed ${message.role === 'user' ? 'text-right' : ''}`}
              >
                {message.text && (
                  <div
                    className={`inline-block max-w-[85%] break-words p-3 ${
                      message.role === 'user' ? 'bg-black text-white' : 'bg-secondary'
                    }`}
                  >
                    <MessageText text={message.text} />
                  </div>
                )}
                {message.cards && (
                  <div className="text-left">
                    <ProductCards products={message.cards.products} />
                    {message.cards.orders.map((order, orderIndex) => (
                      <OrderCard
                        key={`${order.id ?? order.orderNumber ?? orderIndex}`}
                        order={order}
                        onAsk={(text) => void sendText(text)}
                        disabled={streaming}
                      />
                    ))}
                    {message.cards.confirm && (
                      <ConfirmCard
                        confirm={message.cards.confirm}
                        onReply={(text) => void sendText(text)}
                        disabled={streaming}
                      />
                    )}
                  </div>
                )}
                {message.citations && message.citations.length > 0 && (
                  <div className="mt-1 space-y-1 text-[10px] text-muted-foreground">
                    {uniqueCitations(message.citations).map((citation) => (
                      <a
                        key={`${citation.title}-${citation.url}`}
                        href={citation.url}
                        className="block underline underline-offset-2"
                      >
                        Source: {citationLabel(citation)}
                      </a>
                    ))}
                  </div>
                )}
                {message.handoff && (
                  <p className="mt-1 text-[10px] uppercase tracking-widest text-amber-700">
                    Human handoff requested
                  </p>
                )}
              </div>
            ))}
            {streaming && (
              <p className="text-[10px] text-muted-foreground flex items-center gap-2">
                <Loader2 className="w-3 h-3 animate-spin" /> Thinking…
              </p>
            )}
            <div ref={endRef} />
          </div>
          <form onSubmit={send} className="flex shrink-0 gap-2 border-t border-border p-3">
            <Input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask about a product or shipping…"
              className="h-10 rounded-none text-xs"
              aria-label="Chat message"
              maxLength={1000}
            />
            <Button type="submit" aria-label="Send message" disabled={streaming || !input.trim()} className="h-10 w-10 rounded-none p-0">
              <Send className="w-4 h-4" />
            </Button>
          </form>
          {error && (
            <p className="px-4 pb-3 text-[10px] text-destructive" data-trace-id={errorTrace}>
              {error}
            </p>
          )}
        </div>
      )}
      <button
        onClick={() => setOpen((value) => !value)}
        className={`fixed bottom-6 right-4 z-[60] h-12 w-12 items-center justify-center rounded-full bg-black text-white shadow-lg ${open ? 'hidden sm:flex' : 'flex'}`}
        aria-label="Open shopping assistant"
      >
        <MessageCircle className="w-5 h-5" />
      </button>
    </>
  )
}
