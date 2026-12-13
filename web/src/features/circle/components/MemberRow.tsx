import { ChevronRight, Eye, Mic } from 'lucide-react'
import { Link } from 'react-router'
import type { CircleMember } from '@/services'
import { paths } from '@/shared/config/paths'
import { useT } from '@/shared/i18n'
import { Avatar } from '@/shared/ui'
import { capitalizeName } from '../lib/categories'

/** One compact row (~60px): avatar, name + relationship, first note, enrolled icons, chevron. */
export function MemberRow({ member }: { member: CircleMember }) {
  const t = useT()
  const name = capitalizeName(member.displayName)
  const relationship = t.relationships[member.relationship]
  const face = member.photoCount > 0
  const voice = member.voiceEnrolled === true
  const recognized =
    t.circle.recognizedBy[face && voice ? 'both' : face ? 'face' : voice ? 'voice' : 'none']
  const note = member.notes?.[0]

  return (
    <Link
      to={paths.circleMember(member.id)}
      aria-label={t.circle.rowLabel(name, relationship.toLocaleLowerCase('fr-FR'), recognized)}
      className="flex min-h-15 items-center gap-3 px-4 py-2 transition hover:bg-white focus-visible:-outline-offset-3"
    >
      <Avatar name={name} color={member.color} size="md" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-name font-semibold text-ink">{name}</span>
          <span className="shrink-0 text-[0.8125rem] text-ink-2">{relationship}</span>
        </span>
        {note && <span className="truncate text-[0.875rem] text-ink-2">{note}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-ink-2">
        {face && (
          <span title={t.circle.faceEnrolled}>
            <Eye aria-hidden className="size-[18px]" />
            <span className="sr-only">{t.circle.faceEnrolled}</span>
          </span>
        )}
        {voice && (
          <span title={t.circle.voiceEnrolled}>
            <Mic aria-hidden className="size-[18px]" />
            <span className="sr-only">{t.circle.voiceEnrolled}</span>
          </span>
        )}
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-ink-faint" />
    </Link>
  )
}
