import { useState } from 'react'

import type { ChatConfirm } from '../../lib/chatStream'

type Props = {
  confirm: ChatConfirm
  onReply: (text: string) => void
  disabled?: boolean
}

export function ConfirmCard({ confirm, onReply, disabled }: Props) {
  const [answered, setAnswered] = useState<'yes' | 'no' | null>(null)
  const heading = confirm.title || 'Please confirm'
  const body = confirm.message || confirm.prompt || confirm.summary || 'Do you want to go ahead with this?'
  const answer = (choice: 'yes' | 'no') => {
    setAnswered(choice)
    onReply(choice === 'yes' ? 'Yes, confirm' : 'No, keep it')
  }
  return (
    <section aria-label={heading} className="mt-2 w-full border border-black bg-background p-3 text-xs">
      <p className="font-bold uppercase tracking-widest">{heading}</p>
      <p className="mt-1 leading-relaxed">{body}</p>
      {answered ? (
        <p className="mt-2 text-[10px] uppercase tracking-widest text-muted-foreground">
          {answered === 'yes' ? 'Confirmed' : 'Kept as is'}
        </p>
      ) : (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => answer('yes')}
            className="h-9 flex-1 bg-black text-[10px] font-bold uppercase tracking-widest text-white disabled:opacity-50"
          >
            Confirm
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => answer('no')}
            className="h-9 flex-1 border border-black text-[10px] font-bold uppercase tracking-widest disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      )}
    </section>
  )
}
