import * as React from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { getScrollBehavior } from '@/lib/motion'
import { cn } from '@/lib/utils'

/** A row of slides that scrolls natively and snaps to each slide's start. */
export function Carousel({
  className,
  children,
  showArrows = false
}: {
  className?: string
  children: React.ReactNode
  showArrows?: boolean
}) {
  const { i18n } = useTranslation()
  const direction = i18n.dir() === 'rtl' ? -1 : 1
  const viewportRef = React.useRef<HTMLDivElement>(null)
  const [canScrollPrev, setCanScrollPrev] = React.useState(false)
  const [canScrollNext, setCanScrollNext] = React.useState(false)

  const update = React.useCallback(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const position = Math.abs(viewport.scrollLeft)
    setCanScrollPrev(position > 1)
    setCanScrollNext(position < viewport.scrollWidth - viewport.clientWidth - 1)
  }, [])

  React.useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const observer = new ResizeObserver(update)
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [update])

  // Slides can be added without the viewport changing size.
  React.useEffect(update, [children, update])

  const scrollBySlide = (step: 1 | -1) => {
    const viewport = viewportRef.current
    const slide = viewport?.firstElementChild
    if (!viewport || !slide) return
    viewport.scrollBy({
      left: step * direction * slide.getBoundingClientRect().width,
      behavior: getScrollBehavior('smooth')
    })
  }

  const arrowClassName = 'absolute top-1/2 h-8 w-8 -translate-y-1/2 rounded-full rtl:-scale-x-100'

  return (
    <div className="relative" role="region" aria-roledescription="carousel">
      <div
        ref={viewportRef}
        onScroll={update}
        className={cn(
          'scrollbar-hide flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain',
          className
        )}
      >
        {children}
      </div>
      {showArrows && canScrollPrev && (
        <Button
          variant="outline"
          size="icon"
          className={cn(arrowClassName, 'start-4')}
          onClick={() => scrollBySlide(-1)}
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="sr-only">Previous slide</span>
        </Button>
      )}
      {showArrows && canScrollNext && (
        <Button
          variant="outline"
          size="icon"
          className={cn(arrowClassName, 'end-4')}
          onClick={() => scrollBySlide(1)}
        >
          <ArrowRight className="h-4 w-4" />
          <span className="sr-only">Next slide</span>
        </Button>
      )}
    </div>
  )
}

export function CarouselItem({
  className,
  children
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      role="group"
      aria-roledescription="slide"
      className={cn('min-w-0 shrink-0 grow-0 basis-full snap-start', className)}
    >
      {children}
    </div>
  )
}
