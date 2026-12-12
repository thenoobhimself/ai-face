import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { ButtonLink, Page } from '@/shared/ui'

export function NotFound() {
  const t = useT()
  // Rendered outside the layouts (catch-all / error boundary): provides its own landmark.
  return (
    <main id="main">
      <Page title={t.errors.notFoundTitle}>
        <p className="text-ink-muted">{t.errors.notFoundBody}</p>
        <ButtonLink to={paths.home} size="lg" fullWidth>
          {t.errors.goHome}
        </ButtonLink>
      </Page>
    </main>
  )
}
