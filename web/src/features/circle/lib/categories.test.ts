import { describe, expect, it } from 'vitest'
import type { CircleMember } from '@/services'
import { capitalizeName, categoryOf, groupByCategory } from './categories'

const member = (displayName: string, relationship: CircleMember['relationship']): CircleMember => ({
  id: displayName,
  displayName,
  relationship,
  enrolledAt: '2026-12-12T10:00:00.000Z',
  photoCount: 3,
  color: 'blue',
})

describe('circle categories', () => {
  it('maps stored relationships to sections', () => {
    expect(categoryOf('family')).toBe('family')
    expect(categoryOf('partner')).toBe('family')
    expect(categoryOf('friend')).toBe('friends')
    expect(categoryOf('colleague')).toBe('work')
    expect(categoryOf('caregiver')).toBe('other')
  })

  it('maps free-text French relationships', () => {
    expect(categoryOf('Frère')).toBe('family')
    expect(categoryOf('ma grand-mère')).toBe('family')
    expect(categoryOf('cousine')).toBe('family')
    expect(categoryOf('Ami·e')).toBe('friends')
    expect(categoryOf('ma cheffe')).toBe('work')
    expect(categoryOf('voisin')).toBe('other')
  })

  it('groups in order Famille, Amis, Travail, Autres and hides empty sections', () => {
    const groups = groupByCategory([
      member('Zoé', 'colleague'),
      member('Sami', 'family'),
      member('Adam', 'family'),
      member('Nour', 'caregiver'),
    ])
    expect(groups.map((g) => g.category)).toEqual(['family', 'work', 'other'])
    expect(groups[0]?.members.map((m) => m.displayName)).toEqual(['Adam', 'Sami'])
  })

  it('capitalizes names for display only', () => {
    expect(capitalizeName('sami')).toBe('Sami')
    expect(capitalizeName('  jean-pierre dupont ')).toBe('Jean-Pierre Dupont')
    expect(capitalizeName('éloïse')).toBe('Éloïse')
    expect(capitalizeName('McLane')).toBe('McLane')
  })
})
