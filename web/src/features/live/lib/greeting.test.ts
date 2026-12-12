import { describe, expect, it } from 'vitest'
import { fr } from '@/shared/i18n/fr'
import { dayPart, firstName, formatToday } from './greeting'

const at = (h: number, m = 0) => new Date(2026, 11, 12, h, m)

describe('home greeting', () => {
  it('says Bonjour before 18:00 and Bonsoir from 18:00', () => {
    expect(dayPart(at(17, 59))).toBe('day')
    expect(dayPart(at(18, 0))).toBe('evening')
    expect(dayPart(at(0, 30))).toBe('day')
    expect(fr.home.greeting[dayPart(at(9))]('Camille')).toBe('Bonjour Camille')
    expect(fr.home.greeting[dayPart(at(20))]('Camille')).toBe('Bonsoir Camille')
  })

  it('uses the first word of the name, or no name at all', () => {
    expect(firstName('  Camille Martin ')).toBe('Camille')
    expect(firstName('')).toBeNull()
    expect(firstName(null)).toBeNull()
    expect(fr.home.greeting.day(null)).toBe('Bonjour')
    expect(fr.home.greeting.evening(null)).toBe('Bonsoir')
  })

  it('formats today in French, capitalized, without the year', () => {
    expect(formatToday(at(10))).toBe('Samedi 12 décembre')
    expect(formatToday(new Date(2027, 0, 1))).toBe('Vendredi 1 janvier')
  })
})
