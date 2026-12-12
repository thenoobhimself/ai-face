import { describe, expect, it } from 'vitest'
import { parseAiEvent, parseAiMessage, parseAiTracks } from './parseAiEvent'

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

describe('tracks messages', () => {
  const tracks = {
    type: 'tracks',
    time: 12.5,
    tracks: [
      { track_id: 1, status: 'known', person_id: 'p1', bbox: [0.1, 0.2, 0.3, 0.4] },
      { track_id: 2, status: 'unknown', person_id: null, bbox: [0.5, 0.5, 0.6, 0.7] },
      { track_id: 3, status: 'pending', person_id: null, bbox: [0, 0, 0.1, 0.1] },
    ],
  }

  it('parses tracks next to events in one array', () => {
    const out = parseAiMessage(JSON.stringify([tracks, valid]))
    expect(out.map((m) => m.type)).toEqual(['tracks', 'face'])
    expect(parseAiTracks(tracks)?.tracks).toHaveLength(3)
  })

  it('drops invalid tracks and never keeps a person_id outside "known"', () => {
    const parsed = parseAiTracks({
      ...tracks,
      tracks: [
        { track_id: 1, status: 'known', person_id: null, bbox: [0, 0, 0.1, 0.1] },
        { track_id: 2, status: 'unknown', person_id: 'leak', bbox: [0, 0, 0.1, 0.1] },
        { track_id: 3, status: 'known', person_id: 'p1', bbox: [0, 0, 640, 480] },
        { track_id: 4, status: 'weird', person_id: null, bbox: [0, 0, 0.1, 0.1] },
      ],
    })
    expect(parsed?.tracks).toEqual([
      { track_id: 1, status: 'unknown', person_id: null, bbox: [0, 0, 0.1, 0.1] },
      { track_id: 2, status: 'unknown', person_id: null, bbox: [0, 0, 0.1, 0.1] },
    ])
    expect(parseAiTracks({ type: 'tracks', time: 'now', tracks: [] })).toBeNull()
  })
})
