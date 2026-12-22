import {
  Component,
  ComponentType,
  forwardRef,
  ForwardRefExoticComponent,
  lazy,
  ReactNode,
  RefAttributes,
  Suspense,
  useState
} from 'react'

class LoadError extends Error {}

/** Handles code that failed to download; errors of the loaded component pass through. */
class LoadErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { error?: unknown }
> {
  state: { error?: unknown } = {}

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    if (!(error instanceof LoadError)) throw error
    return this.props.fallback
  }
}

/**
 * A component whose code is fetched when it is first shown. `React.lazy` remembers a
 * failed download forever, so retrying starts over with a new one.
 */
export function lazyComponent<TProps extends object, TRef = unknown>(
  load: () => Promise<{ default: ComponentType<any> }>,
  renderLoading: (props: TProps) => ReactNode,
  renderFailed: (props: TProps, retry: () => void) => ReactNode
) {
  const create = () =>
    lazy(() =>
      load().catch((error) => {
        throw new LoadError('Failed to load a part of the app', { cause: error })
      })
    ) as unknown as ForwardRefExoticComponent<TProps & RefAttributes<TRef>>
  let current = create()

  return forwardRef<TRef, TProps>(function LazyComponent(props, ref) {
    const [attempt, setAttempt] = useState(0)
    const Loaded = current
    const ownProps = props as TProps
    const retry = () => {
      current = create()
      setAttempt((count) => count + 1)
    }

    return (
      <LoadErrorBoundary key={attempt} fallback={renderFailed(ownProps, retry)}>
        <Suspense fallback={renderLoading(ownProps)}>
          <Loaded {...ownProps} ref={ref} />
        </Suspense>
      </LoadErrorBoundary>
    )
  })
}
