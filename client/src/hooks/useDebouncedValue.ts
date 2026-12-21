import { useEffect, useState } from 'react'

/**
 * Returns a value that only updates after the input has been quiet for `delay`
 * milliseconds. Used to keep catalog search from firing a request per keystroke.
 */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])

  return debounced
}
