import { fr, type Messages } from './fr'

export type { Messages }

/** Current dictionary. Single switch point when more languages are added. */
const current: Messages = fr

/** Hook form, so components stay correct once the language becomes dynamic. */
export function useT(): Messages {
  return current
}

/** Non-React access (services, loaders, document.title...). */
export const t: Messages = current
