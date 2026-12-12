import type { CircleMember, Relationship } from '@/services'

/** Section of the circle list. Order = display order. */
export const CATEGORIES = ['family', 'friends', 'work', 'other'] as const
export type Category = (typeof CATEGORIES)[number]

/** The relationship keys the app stores today. */
const BY_RELATIONSHIP: Record<Relationship, Category> = {
  family: 'family',
  partner: 'family',
  friend: 'friends',
  colleague: 'work',
  caregiver: 'other',
  other: 'other',
}

/** Free-text relationships (French), matched on a normalized word. */
const KEYWORDS: readonly [Category, readonly string[]][] = [
  [
    'family',
    [
      'famille',
      'frere',
      'soeur',
      'mere',
      'pere',
      'maman',
      'papa',
      'fils',
      'fille',
      'cousin',
      'cousine',
      'oncle',
      'tante',
      'neveu',
      'niece',
      'grand-parent',
      'grand-mere',
      'grand-pere',
      'mamie',
      'papi',
      'petit-fils',
      'petite-fille',
      'mari',
      'femme',
      'epoux',
      'epouse',
      'conjoint',
      'conjointe',
      'partenaire',
      'beau-frere',
      'belle-soeur',
    ],
  ],
  ['friends', ['ami', 'amie', 'ami-e', 'copain', 'copine', 'pote']],
  [
    'work',
    ['collegue', 'chef', 'cheffe', 'manager', 'patron', 'patronne', 'travail', 'boss', 'stagiaire'],
  ],
]

const normalize = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[·.]/g, '-').toLowerCase().trim()

/** Category of a relationship key ('family'...) or a free-text one ('frère', 'ma cheffe'). */
export function categoryOf(relationship: string): Category {
  if (relationship in BY_RELATIONSHIP) return BY_RELATIONSHIP[relationship as Relationship]
  const words = normalize(relationship).split(/\s+/)
  for (const [category, keywords] of KEYWORDS) {
    if (words.some((w) => keywords.includes(w))) return category
  }
  return 'other'
}

/** Non-empty sections in display order, members sorted by name inside each. */
export function groupByCategory(
  members: readonly CircleMember[],
): { category: Category; members: CircleMember[] }[] {
  return CATEGORIES.map((category) => ({
    category,
    members: members
      .filter((m) => categoryOf(m.relationship) === category)
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr')),
  })).filter((g) => g.members.length > 0)
}

/** Display only (stored name unchanged): "jean-pierre dupont" -> "Jean-Pierre Dupont". */
export function capitalizeName(name: string): string {
  return name
    .trim()
    .replace(
      /(^|[\s-])(\p{L})/gu,
      (_m, sep: string, letter: string) => sep + letter.toLocaleUpperCase('fr-FR'),
    )
}
