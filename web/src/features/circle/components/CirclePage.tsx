import { Plus } from 'lucide-react'
import { useLocation } from 'react-router'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { Alert, Button, ButtonLink, Card, Page, Spinner } from '@/shared/ui'
import { useCircleMembers } from '../api/circle'
import { groupByCategory } from '../lib/categories'
import { MemberRow } from './MemberRow'

/** Location state set by the detail page after a removal. */
export interface CircleLocationState {
  removed?: string
}

export function CirclePage() {
  const t = useT()
  const { data: members, isPending, isError, refetch } = useCircleMembers()
  const removed = (useLocation().state as CircleLocationState | null)?.removed

  return (
    <Page
      title={t.circle.title}
      actions={
        members && members.length > 0 ? (
          <span className="text-ink-muted">{t.circle.count(members.length)}</span>
        ) : undefined
      }
    >
      {removed && <Alert tone="success">{t.circle.revoked(removed)}</Alert>}

      {isPending ? (
        <div className="grid place-items-center py-10 text-accent">
          <Spinner size="lg" />
        </div>
      ) : isError ? (
        <Card className="flex flex-col gap-3">
          <Alert>{t.circle.loadError}</Alert>
          <Button onClick={() => void refetch()}>{t.common.retry}</Button>
        </Card>
      ) : members.length === 0 ? (
        <Card className="flex flex-col gap-3 text-center">
          <h2 className="text-xl font-bold">{t.circle.emptyTitle}</h2>
          <p className="text-ink-muted">{t.circle.emptyBody}</p>
          <ButtonLink to={paths.invite} size="lg" fullWidth icon={<Plus aria-hidden />}>
            {t.circle.inviteCta}
          </ButtonLink>
        </Card>
      ) : (
        <>
          <p className="-mt-2 text-ink-muted">{t.circle.intro}</p>
          <ButtonLink to={paths.invite} size="lg" fullWidth icon={<Plus aria-hidden />}>
            {t.circle.inviteCta}
          </ButtonLink>
          {groupByCategory(members).map(({ category, members: group }) => (
            <section
              key={category}
              aria-labelledby={`circle-${category}`}
              className="flex flex-col gap-2"
            >
              <h2
                id={`circle-${category}`}
                className="px-1 text-[0.9375rem] font-semibold text-ink-2"
              >
                {t.circle.categories[category]}
              </h2>
              <ul className="divide-y divide-border overflow-hidden rounded-card glass">
                {group.map((m) => (
                  <li key={m.id}>
                    <MemberRow member={m} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </Page>
  )
}
