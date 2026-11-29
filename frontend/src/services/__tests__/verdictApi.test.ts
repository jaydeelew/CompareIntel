import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'

import { apiPathGlob } from '../../__tests__/msw/paths'
import { server } from '../../__tests__/msw/server'
import { ApiError } from '../api/errors'
import { getVerdict, putVerdict } from '../verdictApi'

describe('verdictApi', () => {
  it('treats a missing or foreign vote as no pick', async () => {
    server.use(
      http.get(apiPathGlob('/api/verdicts/:id'), () => new HttpResponse(null, { status: 404 }))
    )
    await expect(getVerdict('abb24325-7889-c4c5-2b90-3281a08d102c')).resolves.toBeNull()
  })

  it('upserts the winner and sends the anonymous token', async () => {
    let body: Record<string, unknown> | null = null
    let anonHeader: string | null = null
    server.use(
      http.put(apiPathGlob('/api/verdicts'), async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        anonHeader = request.headers.get('X-Verdict-Anon-Token')
        return HttpResponse.json({
          comparison_id: 'saved',
          conversation_id: null,
          turn_index: 0,
          winner_model_id: body.winner_model_id,
          category: null,
          category_source: null,
          counts_for_ranking: false,
          is_anonymous: true,
          selection_changes: 0,
          model_count: 2,
          persisted: true,
        })
      })
    )

    const saved = await putVerdict({
      winnerModelId: 'openai/alpha',
      verdictToken: 'signed-token',
      anonToken: 'anon-token-value-0001',
      turnIndex: 0,
    })
    expect(saved.winner_model_id).toBe('openai/alpha')
    expect(saved.counts_for_ranking).toBe(false)
    expect(body).toMatchObject({
      winner_model_id: 'openai/alpha',
      verdict_token: 'signed-token',
      anon_token: 'anon-token-value-0001',
    })
    expect(anonHeader).toBe('anon-token-value-0001')
  })

  it('does not hide unexpected failures', async () => {
    server.use(
      http.get(apiPathGlob('/api/verdicts/:id'), () => new HttpResponse(null, { status: 500 }))
    )
    await expect(getVerdict('abb24325-7889-c4c5-2b90-3281a08d102c')).rejects.toBeInstanceOf(
      ApiError
    )
  })
})
