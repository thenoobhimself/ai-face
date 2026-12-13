import { Moon, Sun } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useSession } from '@/features/auth/api/session'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { cn } from '@/shared/lib/cn'
import { Button, ButtonLink, Card, Page } from '@/shared/ui'
import { useNow } from '../hooks/useNow'
import { dayPart, firstName, formatToday } from '../lib/greeting'
import { useLiveSession } from './liveSessionContext'
import { RecentList } from './RecentList'
import { StreamStatusBadge } from './StreamStatusBadge'
import { VoicePrototypeCard } from './VoicePrototypeCard'

export function HomePage() {
  const t = useT()
  const navigate = useNavigate()
  const { active, start, stop, player, recent } = useLiveSession()
  const { data: session } = useSession()
  const now = useNow()
  const part = dayPart(now)
  const Icon = part === 'evening' ? Moon : Sun

  return (
    <Page
      title={t.home.greeting[part](firstName(session?.user.displayName))}
      titleAddon={
        <Icon
          aria-hidden
          strokeWidth={2.25}
          className={cn(
            'ml-2 inline-block size-6 align-[-0.1em]',
            part === 'evening' ? 'text-greeting-evening' : 'text-greeting-day',
          )}
        />
      }
    >
      <p className="text-[1.125rem] text-ink-muted">{formatToday(now)}</p>
      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">{t.home.cameraStatus}</h2>
          <StreamStatusBadge status={player.status} variant="dot" />
        </div>
        {!active && <p className="text-ink-muted">{t.home.idleHint}</p>}
      </Card>

      {active ? (
        <div className="flex flex-col gap-3">
          <ButtonLink to={paths.live} size="lg" fullWidth>
            {t.home.openLive}
          </ButtonLink>
          <Button variant="secondary" size="lg" fullWidth onClick={stop}>
            {t.home.stop}
          </Button>
        </div>
      ) : (
        <Button
          size="lg"
          fullWidth
          onClick={() => {
            start() // in the tap handler: unlocks speech on iOS
            void navigate(paths.live)
          }}
        >
          {t.home.start}
        </Button>
      )}

      <VoicePrototypeCard />

      <RecentList items={recent} />
    </Page>
  )
}
