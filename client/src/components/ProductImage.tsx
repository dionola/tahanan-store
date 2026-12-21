import type { ImgHTMLAttributes } from "react"

const PLACEHOLDER = "/placeholder.svg"

/**
 * Product images come from legacy external URLs that can expire. Fall back to
 * the local placeholder once instead of leaving a broken image icon.
 */
export function ProductImage({
  src,
  alt,
  loading = "lazy",
  ...props
}: ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <img
      src={src || PLACEHOLDER}
      alt={alt}
      loading={loading}
      {...props}
      onError={(event) => {
        const image = event.currentTarget
        if (image.dataset.fallback === "true") return
        image.dataset.fallback = "true"
        image.src = PLACEHOLDER
      }}
    />
  )
}
