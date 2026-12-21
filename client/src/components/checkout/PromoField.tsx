import { Loader2 } from 'lucide-react'

import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'

type PromoFieldProps = {
  code: string
  discountCentavos: number
  message: string | null
  checking: boolean
  onCodeChange: (value: string) => void
  onApply: () => void
}

export function PromoField({
  code,
  discountCentavos,
  message,
  checking,
  onCodeChange,
  onApply,
}: PromoFieldProps) {
  return (
    <div>
      <Label htmlFor="promo" className="text-[10px] uppercase tracking-widest">Promo code</Label>
      <div className="mt-2 flex gap-2">
        <Input
          id="promo"
          value={code}
          onChange={(event) => onCodeChange(event.target.value.toUpperCase())}
          className="h-11 rounded-none"
        />
        <Button
          type="button"
          variant="outline"
          onClick={onApply}
          disabled={!code.trim() || checking}
          className="h-11 rounded-none px-5 text-xs uppercase tracking-widest"
        >
          {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Apply'}
        </Button>
      </div>
      {message && (
        <p className={`mt-2 text-[11px] ${discountCentavos > 0 ? 'text-green-700' : 'text-destructive'}`}>
          {message}
        </p>
      )}
    </div>
  )
}
