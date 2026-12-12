/** Home header: greeting (before / from 18:00) and today's date in French. Pure, unit-tested. */

export const EVENING_HOUR = 18

export type DayPart = 'day' | 'evening'

export const dayPart = (now: Date): DayPart => (now.getHours() >= EVENING_HOUR ? 'evening' : 'day')

/** First word of the profile display name, or null when there is none. */
export function firstName(displayName: string | null | undefined): string | null {
  const first = displayName?.trim().split(/\s+/)[0]
  return first ? first : null
}

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

/** "Samedi 12 décembre" (no year, capitalized). */
export function formatToday(now: Date): string {
  const text = dateFormat.format(now)
  return text.charAt(0).toLocaleUpperCase('fr-FR') + text.slice(1)
}
