import { useTranslation } from 'react-i18next'
import { Button } from '../ui/button'

export default function LoadFailed({
  onRetry,
  onBack,
  canReload = false
}: {
  onRetry: () => void
  onBack?: () => void
  /** Offer a reload too: after an update, this version's files may be gone for good. */
  canReload?: boolean
}) {
  const { t } = useTranslation()

  return (
    <div
      role="alert"
      className="text-muted-foreground flex flex-col items-center gap-3 px-4 py-6 text-center text-sm"
    >
      {t("Couldn't load this. Check your connection and try again.")}
      <div className="flex flex-wrap justify-center gap-2">
        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack}>
            {t('Back')}
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t('Retry')}
        </Button>
        {canReload && (
          <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
            {t('Reload')}
          </Button>
        )}
      </div>
    </div>
  )
}
