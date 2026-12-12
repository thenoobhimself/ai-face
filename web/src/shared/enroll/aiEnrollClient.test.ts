import { describe, expect, it, vi } from 'vitest'
import { AiEnrollError, enrollFace, enrollVoice } from './aiEnrollClient'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const jpeg = (n: number) => new Blob([`jpeg-${n}`], { type: 'image/jpeg' })

describe('aiEnrollClient', () => {
  it('posts the ticket and photos as multipart, without cookies or referrer', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json(200, { accepted: 3, photos: [{ index: 0, ok: true, reasons: [] }] }))
    await expect(enrollFace('tkt', [jpeg(1), jpeg(2), jpeg(3)], fetchFn)).resolves.toMatchObject({
      accepted: 3,
    })
    const [url, init] = fetchFn.mock.calls[0]!
    expect(url).toBe('/ai/enroll/face')
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    const form = init!.body as FormData
    expect(form.get('ticket')).toBe('tkt')
    expect(form.getAll('photos')).toHaveLength(3)
  })

  it('turns a 422 into AiEnrollError with the per-photo report', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      json(422, {
        error: 'not_enough_good_photos',
        accepted: 2,
        required: 3,
        photos: [{ index: 1, ok: false, reasons: ['blurry'] }],
      }),
    )
    const err = await enrollFace('tkt', [jpeg(1)], fetchFn).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(AiEnrollError)
    expect(err).toMatchObject({ code: 'not_enough_good_photos', accepted: 2, required: 3 })
    expect((err as AiEnrollError).photos[0]?.reasons).toEqual(['blurry'])
  })

  it('maps voice reasons, unknown errors and network failures', async () => {
    const audio = new Blob(['a'], { type: 'audio/webm' })
    const voice = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json(422, { error: 'voice_rejected', reason: 'too_noisy' }))
    await expect(enrollVoice('t', audio, voice)).rejects.toMatchObject({
      code: 'voice_rejected',
      reason: 'too_noisy',
    })
    expect((voice.mock.calls[0]![1]!.body as FormData).get('audio')).toBeInstanceOf(Blob)

    const weird = vi.fn<typeof fetch>().mockResolvedValue(json(500, { detail: 'boom' }))
    await expect(enrollVoice('t', audio, weird)).rejects.toMatchObject({
      code: 'enrollment_failed',
    })

    const offline = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'))
    await expect(enrollVoice('t', audio, offline)).rejects.toMatchObject({ code: 'network' })
  })
})
