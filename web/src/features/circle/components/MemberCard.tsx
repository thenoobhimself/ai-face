import type { CircleMember } from '@/services'
import { useT } from '@/shared/i18n'
import { formatDate } from '@/shared/lib/date'
import { cn } from '@/shared/lib/cn'
import { Button, signatureStyles } from '@/shared/ui'

interface MemberCardProps {
  member: CircleMember
  onRename: (member: CircleMember) => void
  onRevoke: (member: CircleMember) => void
}

export function MemberCard({ member, onRename, onRevoke }: MemberCardProps) {
  const t = useT()
  return (
    <article
      aria-labelledby={`member-${member.id}`}
      className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-5"
    >
      <div className="flex items-start gap-4">
        <span
          aria-hidden
          className={cn(
            'grid size-14 shrink-0 place-items-center rounded-full bg-white text-2xl font-extrabold ring-[3px] ring-inset',
            signatureStyles[member.color].ring,
            signatureStyles[member.color].text,
          )}
        >
          {member.displayName.charAt(0).toUpperCase()}
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 id={`member-${member.id}`} className="text-xl font-bold break-words">
            {member.displayName}
          </h2>
          <p className="text-ink-muted">{t.relationships[member.relationship]}</p>
          <p className="text-sm text-ink-muted">
            {t.circle.enrolledOn(formatDate(member.enrolledAt))} ·{' '}
            {t.circle.photos(member.photoCount)}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button
          variant="secondary"
          aria-label={t.circle.renameLabel(member.displayName)}
          onClick={() => onRename(member)}
        >
          {t.circle.rename}
        </Button>
        <Button
          variant="secondary"
          className="text-danger"
          aria-label={t.circle.revokeLabel(member.displayName)}
          onClick={() => onRevoke(member)}
        >
          {t.circle.revoke}
        </Button>
      </div>
    </article>
  )
}
