/**
 * Step 7's follow-up request uses the same processing-then-results spotlight as
 * the first comparison. The first comparison can still be loading when step 7
 * opens; that tail is not this round. Once a new request starts, the round
 * stays active until the step changes so the results pin survives the first token.
 */
export function advanceFollowUpStreamingRound(state: {
  step: string | null
  loading: boolean
  followUpSubmitStarted: boolean
  streamAnswerStarted: boolean
  sawIdle: boolean
  round: boolean
}): { sawIdle: boolean; round: boolean; startedRound: boolean } {
  if (state.step !== 'follow-up') {
    return { sawIdle: false, round: false, startedRound: false }
  }
  const sawIdle = state.sawIdle || (!state.loading && !state.followUpSubmitStarted)
  // A new request clears streamAnswerStarted before its processing panel mounts.
  // The first comparison's finished stream leaves that flag set. A loading blip
  // while it is still set is not a new round: latching one pins the results for
  // the rest of step 7 and scrolls the page under the finger.
  const rising =
    state.loading && (state.followUpSubmitStarted || (sawIdle && !state.streamAnswerStarted))
  // Cancel before any token: release the round so the composer can seat again.
  // A finished stream keeps streamAnswerStarted, so the results pin stays up
  // until the step changes.
  const round = (state.round || rising) && (state.loading || state.streamAnswerStarted || rising)
  return {
    sawIdle,
    round,
    startedRound: rising && !state.round,
  }
}

/**
 * Mobile step 7 keeps the results ring and the composer ring after the card
 * is revealed, so a flicker of the streaming flag does not remount them.
 * That hold has to yield once this step's own request is in the shared
 * processing/results spotlight. Otherwise the processing card stays in the dim.
 */
export function mobileFollowUpRequestOwnsSpotlight(args: {
  step: string | null
  ringsRevealed: boolean
  hasStreamingRect: boolean
  followUpRound: boolean
}): boolean {
  return Boolean(
    args.step === 'follow-up' && args.ringsRevealed && args.hasStreamingRect && args.followUpRound
  )
}
