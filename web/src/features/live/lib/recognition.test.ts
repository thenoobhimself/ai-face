import { describe, expect, it } from 'vitest'
import type { CircleMember } from '@/services'
import { resolveEvent } from './recognition'

const sami: CircleMember = {
  id: 'p_sami',
  displayName: 'Sami',
  relationship: 'family',
  enrolledAt: '2026-12-12T00:00:00Z',
  photoCount: 5,
  color: 'amber',
}
const ev = (person_id: string, confidence: number) =>
  ({ type: 'face', person_id, confidence, time: 1 }) as const

describe('resolveEvent', () => {
  it('maps person_id to the circle member', () => {
    expect(resolveEvent(ev('p_sami', 0.9), [sami], 'medium')).toBe(sami)
  })

  it('ignores people outside the circle (revoked, unknown)', () => {
    expect(resolveEvent(ev('p_other', 0.99), [sami], 'medium')).toBeNull()
  })

  it('applies the sensitivity threshold', () => {
    // 0.5 = similarity exactly at the AI service threshold (voice module scale)
    expect(resolveEvent(ev('p_sami', 0.55), [sami], 'medium')).toBeNull()
    expect(resolveEvent(ev('p_sami', 0.55), [sami], 'high')).toBe(sami)
    expect(resolveEvent(ev('p_sami', 0.65), [sami], 'low')).toBeNull()
    expect(resolveEvent(ev('p_sami', 0.65), [sami], 'medium')).toBe(sami)
  })
})
