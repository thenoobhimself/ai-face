import { describe, expect, it } from 'vitest'
import { parseAiEvent, parseAiMessage } from './parseAiEvent'

const valid = {
  type: 'face',
  person_id: 'p1',
  confidence: 0.9,
  time: 1797031771.2,
  bbox: [1, 2, 3, 4],
}

describe('parseAiEvent', () => {
  it('accepts the contract shape from the vision/voice briefs', () => {
    expect(parseAiEvent(valid)).toEqual(valid)
    expect(parseAiEvent({ type: 'voice', person_id: 'p2', confidence: 0.84, time: 1 })).toEqual({
      type: 'voice',
      person_id: 'p2',
      confidence: 0.84,
      time: 1,
    })
  })

  it.each([
    ['unknown type', { ...valid, type: 'gait' }],
    ['missing person', { ...valid, person_id: '' }],
    ['null person (Unknown)', { ...valid, person_id: null }],
    ['confidence > 1', { ...valid, confidence: 1.2 }],
    ['NaN time', { ...valid, time: Number.NaN }],
    ['not an object', 'face'],
  ])('rejects %s', (_label, value) => {
    expect(parseAiEvent(value)).toBeNull()
  })

  it('drops a malformed bbox but keeps the event', () => {
    expect(parseAiEvent({ ...valid, bbox: [1, 2] })).not.toHaveProperty('bbox')
  })
})

describe('parseAiMessage', () => {
  it('parses one event or an array, drops invalid items and bad JSON', () => {
    expect(parseAiMessage(JSON.stringify(valid))).toHaveLength(1)
    expect(parseAiMessage(JSON.stringify([valid, { nope: 1 }, valid]))).toHaveLength(2)
    expect(parseAiMessage('{oops')).toEqual([])
    expect(parseAiMessage(new ArrayBuffer(2))).toEqual([])
  })
})
