import { useState } from 'react'

/**
 * False until something is first opened, and true from then on. Lets a list item leave
 * out its dialogs until they are needed, while closing them can still animate.
 */
export function useMountOnOpen(open: boolean) {
  const [wasOpened, setWasOpened] = useState(open)
  if (open && !wasOpened) setWasOpened(true)
  return wasOpened || open
}
