# Global crossfade — design

## Context

Crossfade today is exclusively per-track: `AudioItem.crossFade` (seconds, default 0). The audio engine (`app/composables/useAudioEngine.ts`) schedules an automatic crossfade in `scheduleCueTriggers()` only when `item.crossFade > 0`, and manual triggers (`playCue()` via click, hotkey, MIDI, cart, HTTP API) always cut abruptly — the new cue starts at full volume while any playing cues keep playing or are stopped by ducking.

Operators running live shows want a single project-level setting that makes every transition smooth unless a cue explicitly opts out by setting its own crossfade.

## Decisions

### D1: Project-level `defaultCrossFade`, optional, default disabled

Add `defaultCrossFade?: number` (seconds) to the `Project` interface. Absent or `0` means the feature is off and behavior is identical to today. Supplied via `normalizeProject()` in `app/utils/migrations.ts` — additive default, no schema version bump required since the field is optional and older builds safely ignore unknown fields.

Alternatives considered and rejected:
- App-level setting in `userData`: rejected — crossfade is a creative/show decision that should travel with the project file when shared between operators.
- Schema bump with explicit migration: unnecessary for a single optional scalar; `normalizeProject()` already handles this pattern for `visualDisplayEnabled`.

### D2: Resolution rule — per-track wins, zero means inherit

```
effectiveCrossFade(item, project) = item.crossFade > 0 ? item.crossFade : (project?.defaultCrossFade ?? 0)
```

A per-track `crossFade` above zero always overrides the global default. A per-track value of `0` means "inherit the global default" — there is no per-track "explicitly disable crossfade" sentinel in v1. If that need arises, a sentinel (e.g. `-1`) can be added in a future change without breaking the resolution rule.

A `resolveCrossFade(item, project)` helper lives in `app/types/project.ts` next to the type definitions so both the engine and UI components share one implementation.

### D3: Automatic transitions use the resolved value

In `scheduleCueTriggers()`, the crossfade trigger condition changes from `item.crossFade > 0` to `resolveCrossFade(item, currentProject.value) > 0`. The resolved value is used both for scheduling the trigger time (`trimmedDuration - effectiveCrossFade`) and as the duration passed to `startCrossfadeTrack()`. All existing guards remain: non-cart, non-looping only.

### D4: Manual switching crossfades when a default is set

`playCue()` is the single entry point for all manual triggers (playlist click, `triggerByUuid`, `triggerByIndex`, cart hotkeys, MIDI, HTTP API, workspace listeners). At the top of `playCue()`:

1. Compute `effectiveCrossFade = resolveCrossFade(item, currentProject.value)`.
2. If `effectiveCrossFade <= 0`, or no other cues are active, or the item is a cart item (`item.index[0] === -1`) → proceed with the existing immediate-play path (current behavior, zero added latency).
3. Otherwise, perform a manual crossfade:
   - Capture the list of currently active cues (the "outgoing" set).
   - For each outgoing cue: cancel its scheduled triggers, suppress its ducking restoration, fade its volume to 0 over `effectiveCrossFade` seconds, and remove it from `activeCues` immediately (so the new cue's ducking sees a clean slate). Stop and unload the Howl after the fade completes via `setTimeout`.
   - Start the new cue via `setupCueForPlayback(item, 0)` and fade in from 0 to target volume over `effectiveCrossFade` seconds.
   - The new cue's own `duckingBehavior` applies normally on its `onload` — the outgoing cues are already gone from `activeCues`, so `stop-all` and `duck-others` modes see only the new cue.

**Cart item exemption**: cart items (`index[0] === -1`) never crossfade on manual trigger. They are one-shot effects (stingers, alarms) where any added latency is unacceptable. This matches the existing rule that cart items never crossfade automatically.

**Ducking suppression on outgoing cues**: when an outgoing cue is faded out manually, its `duckingBehavior` must not fire. Since outgoing cues are removed from `activeCues` before the new cue's `onload` runs `applyDucking`, and `restoreDuckedVolumes` is only called from `finalizeCue`/`stopCue` (which we bypass for the manual fade-out path), the outgoing cue's ducking neither applies to nor restores from other cues. The new cue's ducking applies cleanly because the outgoing cues are already gone.

**Group tracking**: outgoing cues that belong to a tracked group are removed from `activeCues`; the existing group-end propagation in the manual fade-out path mirrors what `stopCue()` does — if no group members remain active, group tracking stops. The incoming cue starts its own group tracking via `updateGroupProgress` in `setupCueForPlayback`.

### D5: UI — Playback tab in ControlConfigModal

`ControlConfigModal.vue` gains a third tab "Playback" alongside Keyboard and MIDI. It contains a single numeric input for the default crossfade duration (seconds, 0–10 range, 0.1 step, matching the per-track input constraints in `WaveformTrimmer.vue`), with a label and hint text. The value binds to `defaultCrossFade` via `useProject()`'s computed + setter, following the exact pattern of `visualDisplayEnabled`.

Alternatives considered and rejected:
- ProjectHeader toolbar control: too little space, poor discoverability.
- Dedicated ProjectSettingsModal: premature — only one setting today; the ControlConfigModal pattern is established and extensible.

### D6: Per-track inheritance indicator

- `rowDisplay.ts` `behaviourChips()`: when `item.crossFade === 0` and the project `defaultCrossFade > 0`, the crossfade chip shows the effective (global) value with a "(global)" suffix or equivalent visual distinction, so operators can see at a glance which cues inherit vs. override.
- `WaveformTrimmer.vue`: when inheriting the global default, the crossfade region on the waveform is drawn in a ghosted/dashed style (vs. solid for explicit per-track values), and the crossfade time field shows the effective value as placeholder/ghost text. Dragging the handle or editing the field sets an explicit per-track value (transitioning from inherit to override).

### D7: Seek, pause, resume, and mutation behavior

All existing trigger lifecycle behavior is preserved because the resolved crossfade is computed at schedule time inside `scheduleCueTriggers()`:
- Pause cancels triggers; resume re-arms them with the currently resolved value.
- Seek recomputes trigger times from the new position using the resolved value.
- Editing `item.crossFade` or `project.defaultCrossFade` while a cue plays calls `rescheduleCueTriggers()` (debounced 100 ms), which re-resolves and re-arms.
- The manual-switch crossfade path (D4) is a one-shot action at trigger time; it does not schedule persistent timers on the outgoing cues beyond the fade-out completion `setTimeout`.

## Open questions for review

- None blocking. The cart-item exemption, ducking suppression, and zero-means-inherit semantics were confirmed with the requester before writing this design.
