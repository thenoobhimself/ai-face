const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

/** "12 décembre 2026" */
export function formatDate(iso: string): string {
  return dateFmt.format(new Date(iso))
}

const dateTimeFmt = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
})

/** "lundi 14 décembre à 10:00" */
export function formatDateTime(iso: string): string {
  return dateTimeFmt.format(new Date(iso))
}
