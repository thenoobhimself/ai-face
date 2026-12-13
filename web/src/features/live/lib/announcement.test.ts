import { describe, expect, it } from 'vitest'
import { t } from '@/shared/i18n'
import { announcementText } from './announcement'

const spoken = (r: keyof typeof t.live.spokenRelation) => t.live.spokenRelation[r]
const sami = {
  displayName: 'Sami',
  relationship: 'family' as const,
  notes: ['Ton frère, vit à Lyon', 'Sa fille s’appelle Inès'],
}

describe('announcementText (profile -> spoken text)', () => {
  it('discreet says the first name only', () => {
    expect(announcementText(sami, 'discreet', spoken)).toBe('Sami')
  })

  it('normal adds the relationship', () => {
    expect(announcementText(sami, 'normal', spoken)).toBe('Sami, famille')
  })

  it('assisted adds the first memo note', () => {
    expect(announcementText(sami, 'assisted', spoken)).toBe('Sami, famille, Ton frère, vit à Lyon')
  })

  it('skips an empty relationship ("other") and missing notes', () => {
    const karim = { displayName: 'Karim', relationship: 'other' as const }
    expect(announcementText(karim, 'normal', spoken)).toBe('Karim')
    expect(announcementText(karim, 'assisted', spoken)).toBe('Karim')
  })
})
