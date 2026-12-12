import { isRouteErrorResponse, useRouteError } from 'react-router'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { Button, ButtonLink, Page } from '@/shared/ui'
import { NotFound } from './NotFound'

/** Route error boundary. Never shows raw error details to the user. */
export function ErrorPage() {
  const t = useT()
  const error = useRouteError()

  if (isRouteErrorResponse(error) && error.status === 404) return <NotFound />
  if (import.meta.env.DEV) console.error(error)

  return (
    <main id="main">
      <Page title={t.errors.generic}>
        <Button size="lg" fullWidth onClick={() => window.location.reload()}>
          {t.common.retry}
        </Button>
        <ButtonLink to={paths.home} variant="secondary" size="lg" fullWidth>
          {t.errors.goHome}
        </ButtonLink>
      </Page>
    </main>
  )
}
