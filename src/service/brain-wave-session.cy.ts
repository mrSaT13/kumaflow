import {
  endBrainRadioSession,
  filterRadioSessionEvents,
  getRadioSessionContext,
  getRadioSessionId,
  nextBrainBatch,
  registerRadioSessionTracks,
  startBrainRadioSession,
} from '@/service/brain-wave-session'

describe('recommendation radio session + batches', () => {
  afterEach(() => {
    endBrainRadioSession()
  })

  it('numbers batches and maps rendered tracks to the originating batch', () => {
    const radioSessionId = startBrainRadioSession()
    expect(getRadioSessionId()).to.equal(radioSessionId)

    const first = nextBrainBatch()
    expect(first.radio_session_id).to.equal(radioSessionId)
    expect(first.sequence).to.equal(1)
    expect(first.batch_id).to.equal(`${radioSessionId}:batch-1`)
    registerRadioSessionTracks(first, [
      { track_id: 'a', rendered_position: 0 },
      { track_id: 'b', rendered_position: 1 },
    ])

    const second = nextBrainBatch()
    expect(second.sequence).to.equal(2)
    expect(second.batch_id).to.equal(`${radioSessionId}:batch-2`)
    registerRadioSessionTracks(second, [{ track_id: 'c', rendered_position: 0 }])

    expect(getRadioSessionContext('a')).to.include({
      radio_session_id: radioSessionId,
      batch_id: first.batch_id,
      sequence: 1,
      rendered_position: 0,
    })
    expect(getRadioSessionContext('b')).to.include({ rendered_position: 1 })
    expect(getRadioSessionContext('c')).to.include({
      batch_id: second.batch_id,
      sequence: 2,
      rendered_position: 0,
    })
  })

  it('keeps legacy + current session events and excludes previous sessions', () => {
    const radioSessionId = startBrainRadioSession()
    const events = [
      { id: 'legacy' },
      { id: 'current', radio_session_id: radioSessionId },
      { id: 'previous', radio_session_id: 'rad-previous' },
      { id: 'other', radioSessionId: 'rad-other' },
    ]
    expect(filterRadioSessionEvents(events, radioSessionId).map((e) => e.id)).to.deep.equal([
      'legacy',
      'current',
    ])
  })

  it('starting a session replaces the previous one', () => {
    const previous = startBrainRadioSession()
    const current = startBrainRadioSession()
    expect(current).not.to.equal(previous)
    expect(filterRadioSessionEvents([{ radio_session_id: previous }], current)).to.deep.equal([])
  })
})
