import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { createReview, getReviews, type Review } from '../../services/reviews'
import { toast } from '../ui/toaster'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'

export function ProductReviews({
  productId,
  isAuthenticated,
}: {
  productId: number
  isAuthenticated: boolean
}) {
  const [reviews, setReviews] = useState<Review[]>([])
  const [rating, setRating] = useState(5)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    getReviews(productId).then(setReviews).catch(() => undefined)
  }, [productId])

  const average = reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : 0

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      const result = await createReview({ productId, rating, title, body })
      toast({ title: 'Review submitted', description: result.message, variant: 'success' })
      setTitle('')
      setBody('')
    } catch (err) {
      toast({
        title: 'Could not submit review',
        description: err instanceof Error ? err.message : 'Try again',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-16 border-t border-border pt-10">
      <div className="flex items-end justify-between mb-6">
        <h2 className="text-2xl font-bold uppercase tracking-tighter">Reviews</h2>
        {reviews.length > 0 && (
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            {average.toFixed(1)} / 5 · {reviews.length} review(s)
          </p>
        )}
      </div>

      {reviews.length === 0 ? (
        <p className="text-sm text-muted-foreground mb-8">No approved reviews yet.</p>
      ) : (
        <div className="space-y-4 mb-10">
          {reviews.map((review) => (
            <article key={review.id} className="border border-border p-4">
              <div className="flex justify-between gap-4">
                <p className="text-sm font-bold uppercase">{review.title}</p>
                <p className="text-xs text-amber-600">{'★'.repeat(review.rating)}</p>
              </div>
              <p className="text-sm text-muted-foreground mt-2">{review.body}</p>
              <p className="text-[10px] uppercase tracking-widest text-muted-foreground mt-3">
                {review.authorName || 'Customer'} · {new Date(review.createdAt).toLocaleDateString('en-PH')}
              </p>
            </article>
          ))}
        </div>
      )}

      {isAuthenticated ? (
        <form onSubmit={submit} className="space-y-4 max-w-xl">
          <h3 className="text-xs font-bold uppercase tracking-[0.2em]">Write a review</h3>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setRating(value)}
                className={`text-2xl ${value <= rating ? 'text-amber-500' : 'text-muted-foreground'}`}
                aria-label={`${value} star${value === 1 ? '' : 's'}`}
              >
                ★
              </button>
            ))}
          </div>
          <div>
            <Label htmlFor="review-title" className="text-[10px] uppercase tracking-widest">Title</Label>
            <Input id="review-title" required value={title} onChange={(e) => setTitle(e.target.value)} className="mt-2 rounded-none" />
          </div>
          <div>
            <Label htmlFor="review-body" className="text-[10px] uppercase tracking-widest">Review</Label>
            <textarea
              id="review-body"
              required
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="mt-2 w-full border border-border bg-background p-3 text-sm"
            />
          </div>
          <Button type="submit" disabled={saving} className="rounded-none">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Submit for moderation'}
          </Button>
        </form>
      ) : (
        <p className="text-xs text-muted-foreground">Sign in to leave a review.</p>
      )}
    </section>
  )
}
