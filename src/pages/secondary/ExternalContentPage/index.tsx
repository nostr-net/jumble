import ExternalContent from '@/components/ExternalContent'
import ExternalContentInteractions from '@/components/ExternalContentInteractions'
import StuffStats from '@/components/StuffStats'
import SecondaryPageLayout from '@/layouts/SecondaryPageLayout'
import { useSecondaryPageLocation } from '@/PageManager'
import { forwardRef, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import NotFoundPage from '../NotFoundPage'

const ExternalContentPage = forwardRef(({ index }: { index?: number }, ref) => {
  const { t } = useTranslation()
  const [id, setId] = useState<string | undefined>()
  const { search } = useSecondaryPageLocation()

  useEffect(() => {
    const searchParams = new URLSearchParams(search)
    const id = searchParams.get('id')
    if (id) {
      setId(id)
    }
  }, [search])

  if (!id) return <NotFoundPage index={index} />

  return (
    <SecondaryPageLayout
      canvas
      ref={ref}
      index={index}
      title={t('External Content')}
      displayScrollToTopButton
    >
      <div className="bg-card mx-(--card-inset) my-2 rounded-lg px-4 py-3 shadow-xs">
        <ExternalContent content={id} mustLoadMedia />
        <StuffStats
          className="mt-3"
          classNames={{ topList: '-mx-4', topListContent: 'px-4' }}
          stuff={id}
          fetchIfNotExisting
          displayTopZapsAndLikes
        />
      </div>
      <ExternalContentInteractions externalContent={id} />
    </SecondaryPageLayout>
  )
})
ExternalContentPage.displayName = 'ExternalContentPage'
export default ExternalContentPage
