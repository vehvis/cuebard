## MODIFIED Requirements

### Requirement: Crossfade triggers at a scheduled time, not via polling

When a cue has an effective crossfade above zero and is not a cart item, the engine SHALL schedule the crossfade trigger at cue start (after `howl.duration()` is known) for the time `trimmedDuration - effectiveCrossFade`. The effective crossfade is the cue's own `crossFade` when above zero, otherwise the project-level `defaultCrossFade` (or zero when neither is set). At the trigger time the engine SHALL fade the current cue to 0 over `effectiveCrossFade` seconds and start the resolved next item via `startCrossfadeTrack`. The trigger MUST fire within 10 ms of its scheduled time.

#### Scenario: Crossfade fires within 10 ms of scheduled point

- **GIVEN** a cue with `trimmedDuration = 10 s` and `crossFade = 2 s`
- **WHEN** the cue starts playing
- **THEN** the engine SHALL schedule the crossfade trigger for the 8.0 s mark
- **AND** the trigger SHALL fire within 10 ms of audio time 8.0 s
- **AND** at that moment the engine SHALL fade the current cue's volume to 0 over 2 s
- **AND** invoke `startCrossfadeTrack(nextItem, 2)` where `nextItem` is resolved per `endBehavior`

#### Scenario: Project default crossfade applies when per-track is zero

- **GIVEN** a cue with `trimmedDuration = 10 s`, `crossFade = 0`, and a project with `defaultCrossFade = 3 s`
- **WHEN** the cue starts playing
- **THEN** the engine SHALL schedule the crossfade trigger for the 7.0 s mark
- **AND** at that moment fade the current cue's volume to 0 over 3 s
- **AND** invoke `startCrossfadeTrack(nextItem, 3)`

#### Scenario: Per-track crossfade overrides the project default

- **GIVEN** a cue with `crossFade = 2 s` and a project with `defaultCrossFade = 5 s`
- **WHEN** the cue starts playing
- **THEN** the crossfade SHALL use 2 s, not 5 s

#### Scenario: No crossfade when neither per-track nor project default is set

- **GIVEN** a cue with `crossFade = 0` and a project with `defaultCrossFade` absent or `0`
- **WHEN** the cue starts playing
- **THEN** no crossfade trigger SHALL be scheduled

#### Scenario: Crossfade fires only once per cue

- **WHEN** the scheduled crossfade trigger has fired for a cue
- **THEN** the same trigger SHALL NOT fire again for that cue instance
- **AND** the engine SHALL NOT also fire a stop-fade on the same cue

#### Scenario: Cart items do not crossfade

- **GIVEN** a cue whose `item.index[0] === -1` (cart item)
- **WHEN** the cue starts
- **THEN** no crossfade trigger SHALL be scheduled, regardless of per-track or project default crossfade

### Requirement: Stop-fade triggers at a scheduled time, not via polling

When a non-cart cue has `stopFade > 0` and the effective crossfade (per-track or project default) does not also apply, the engine SHALL schedule a stop-fade trigger at cue start for the time `trimmedDuration - stopFade`. At that time the engine SHALL fade the cue's volume to 0 over `stopFade` seconds. The trigger MUST fire within 10 ms of its scheduled time.

#### Scenario: Stop-fade fires when no crossfade applies

- **GIVEN** a non-cart cue with `trimmedDuration = 10 s`, `stopFade = 1 s`, `crossFade = 0`, and project `defaultCrossFade = 0`
- **WHEN** the cue starts
- **THEN** the engine SHALL schedule the stop-fade for the 9.0 s mark
- **AND** the trigger SHALL fire within 10 ms of audio time 9.0 s
- **AND** fade the cue's volume to 0 over 1 s

#### Scenario: Crossfade takes priority over stop-fade

- **GIVEN** a cue with `crossFade = 0`, `stopFade = 1 s`, and project `defaultCrossFade = 2 s`
- **WHEN** the cue starts
- **THEN** only the crossfade trigger SHALL be scheduled (using the project default)
- **AND** no stop-fade trigger SHALL fire for this cue

### Requirement: Manual cue switches crossfade when a default is set

When `playCue(item)` is invoked manually (playlist click, hotkey, MIDI, cart, HTTP API) while other cues are active, and the effective crossfade (per-track `crossFade` or project `defaultCrossFade`) is above zero, and the item is not a cart item, the engine SHALL crossfade instead of cutting: all currently active cues SHALL fade to 0 over `effectiveCrossFade` seconds and be removed from `activeCues` immediately, and the new cue SHALL start at volume 0 and fade in to its target volume over `effectiveCrossFade` seconds. When the effective crossfade is zero, no other cues are active, or the item is a cart item, the engine SHALL start the cue immediately at full volume with no added latency.

#### Scenario: Manual switch crossfades with project default

- **GIVEN** cue A is playing and the project has `defaultCrossFade = 2 s`
- **WHEN** the operator manually triggers cue B (which has `crossFade = 0`)
- **THEN** cue A SHALL fade to 0 over 2 s and be removed from `activeCues` immediately
- **AND** cue B SHALL start at volume 0 and fade in to its target volume over 2 s

#### Scenario: Manual switch is immediate when no default is set

- **GIVEN** cue A is playing and the project has `defaultCrossFade = 0` (or absent)
- **WHEN** the operator manually triggers cue B
- **THEN** cue B SHALL start immediately at full volume with no fade
- **AND** cue A SHALL be unaffected (subject to its own ducking/end behavior as today)

#### Scenario: Cart item manual trigger never crossfades

- **GIVEN** cue A is playing and the project has `defaultCrossFade = 2 s`
- **WHEN** the operator manually triggers cart item C
- **THEN** cue C SHALL start immediately at full volume with no fade and no added latency

#### Scenario: Manual switch with no other active cues is immediate

- **GIVEN** no cues are playing and the project has `defaultCrossFade = 2 s`
- **WHEN** the operator manually triggers cue B
- **THEN** cue B SHALL start immediately at full volume (or with its own `playFade` if set)

#### Scenario: Outgoing cue's ducking does not fire during manual crossfade

- **GIVEN** cue A is playing with `duckingBehavior.mode = 'stop-all'` and the project has `defaultCrossFade = 2 s`
- **WHEN** the operator manually triggers cue B
- **THEN** cue A SHALL fade out over 2 s without its ducking behavior firing
- **AND** cue B's own ducking behavior SHALL apply normally (seeing only itself in `activeCues`)

### Requirement: Scheduled triggers are recomputed on item mutation

When `item.crossFade`, `item.stopFade`, `item.outPoint`, `item.inPoint`, or the project-level `defaultCrossFade` changes for a currently-active cue, the engine SHALL reschedule the affected triggers using the newly resolved effective crossfade. Reschedules MAY be debounced at up to 100 ms.

#### Scenario: Changing crossFade duration reschedules the trigger

- **GIVEN** a cue with `trimmedDuration = 10 s` and `crossFade = 1 s` (trigger at 9.0 s), currently at 5.0 s
- **WHEN** `item.crossFade` is updated to 3 s
- **THEN** the engine SHALL cancel the previous trigger
- **AND** schedule a new trigger for audio-time 7.0 s

#### Scenario: Changing the project default reschedules cues inheriting it

- **GIVEN** a cue with `crossFade = 0` inheriting project `defaultCrossFade = 1 s` (trigger at 9.0 s), currently at 5.0 s
- **WHEN** `defaultCrossFade` is updated to 3 s
- **THEN** the engine SHALL cancel the previous trigger
- **AND** schedule a new trigger for audio-time 7.0 s

#### Scenario: Clearing crossFade cancels the trigger

- **GIVEN** a cue with a scheduled crossfade trigger (from per-track or project default)
- **WHEN** the effective crossfade becomes 0 (both per-track and project default are 0)
- **THEN** the engine SHALL cancel the trigger
- **AND** SHALL NOT fire the trigger
