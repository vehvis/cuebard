## 1. Data model

- [ ] 1.1 Add `defaultCrossFade?: number` to the `Project` interface in `app/types/project.ts` (optional, seconds, comment: project-level default crossfade; absent/0 = disabled)
- [ ] 1.2 Add `resolveCrossFade(item: AudioItem, project: Project | null): number` helper to `app/types/project.ts` — returns `item.crossFade > 0 ? item.crossFade : (project?.defaultCrossFade ?? 0)`
- [ ] 1.3 Add `defaultCrossFade` default (`0`) to `normalizeProject()` in `app/utils/migrations.ts` (additive, no schema bump)
- [ ] 1.4 Add `defaultCrossFade` computed and `setDefaultCrossFade(value: number)` to `app/composables/useProject.ts`, following the `visualDisplayEnabled` pattern; export both from the composable
- [ ] 1.5 Include `defaultCrossFade` in `createNewProject()` defaults in `app/composables/useProject.ts`

## 2. Audio engine: automatic transitions

- [ ] 2.1 In `app/composables/useAudioEngine.ts` `scheduleCueTriggers()`: replace the `item.crossFade && item.crossFade > 0` condition with `resolveCrossFade(item, currentProject.value) > 0`; compute `const effectiveCrossFade = resolveCrossFade(item, currentProject.value)` once at the top of the crossfade branch
- [ ] 2.2 Use `effectiveCrossFade` for the trigger time calculation (`trimmedDuration - effectiveCrossFade`) and pass it to `startCrossfadeTrack(nextItem, effectiveCrossFade)` instead of `item.crossFade!`
- [ ] 2.3 Verify the stop-fade `else if` branch still correctly yields to crossfade when the resolved (not just per-track) crossfade is > 0

## 3. Audio engine: manual switching crossfade

- [ ] 3.1 In `playCue()` in `app/composables/useAudioEngine.ts`: after the already-playing guard, compute `effectiveCrossFade = resolveCrossFade(item, currentProject.value)` and `isCartItem`; if `effectiveCrossFade <= 0 || activeCues.value.size === 0 || isCartItem`, fall through to the existing immediate-play path unchanged
- [ ] 3.2 Implement the manual crossfade path: snapshot outgoing cues from `activeCues`; for each, call `cancelCueTriggers(cue)`, clear its progress interval, fade `cue.howl` from current volume to 0 over `effectiveCrossFade * 1000` ms, delete from `activeCues` immediately, handle group-end propagation (mirror `stopCue()`'s group check), and `setTimeout(() => { cue.howl.stop(); cue.howl.unload(); }, effectiveCrossFade * 1000)`
- [ ] 3.3 Start the incoming cue via `setupCueForPlayback(item, 0)`, `playHowl()`, then `fadeCue(cue, 0, clampVolume(item.volume), effectiveCrossFade * 1000)`; call `handleStartBehavior(item)`
- [ ] 3.4 Verify ducking: outgoing cues are already removed from `activeCues` before the incoming cue's `onload` fires `applyDucking`, so the incoming cue's ducking sees a clean slate and the outgoing cues' ducking never fires; add a comment documenting this invariant
- [ ] 3.5 Verify `startCrossfadeTrack()` (automatic path) is unaffected — it already accepts an explicit duration parameter

## 4. UI: Playback tab in ControlConfigModal

- [ ] 4.1 Add a third tab button "Playback" to the tab bar in `app/components/ControlConfigModal.vue` (alongside Keyboard and MIDI), with a `playback` tab id and an icon (e.g. `graphic_eq` or `swap_horiz`)
- [ ] 4.2 Add the Playback tab panel: a labeled numeric input for default crossfade (seconds, min 0, max 10, step 0.1), bound to `defaultCrossFade` from `useProject()` via `setDefaultCrossFade()` on change
- [ ] 4.3 Add hint text explaining: used when a cue has no crossfade of its own; applies to automatic transitions and manual cue switching; cart items are exempt
- [ ] 4.4 Disable the input when no project is open

## 5. UI: per-track inheritance indicator

- [ ] 5.1 In `app/utils/rowDisplay.ts` `behaviourChips()`: accept the project (or resolved default) as a parameter; when `item.crossFade === 0` and `defaultCrossFade > 0`, emit the crossfade chip with the effective value and a distinguishing marker (e.g. suffix " (global)" via a new locale string)
- [ ] 5.2 Update all `behaviourChips()` call sites to pass the project/default through
- [ ] 5.3 In `app/components/WaveformTrimmer.vue`: when `item.crossFade === 0` and the project default is > 0, draw the crossfade region on the canvas in a ghosted style (lower alpha, dashed boundary lines) and show the effective value as placeholder text in the crossfade time input; interacting with the handle or input sets an explicit per-track `crossFade` (transitioning from inherit to override)

## 6. Localization

- [ ] 6.1 Add to `locales/en.json` under `cart`: `tabPlayback` ("Playback"), `defaultCrossfade` ("Default crossfade"), `defaultCrossfadeHint` (explanation text), `defaultCrossfadeSeconds` ("seconds" or unit label)
- [ ] 6.2 Add to `locales/en.json` under `rows`: `chipCrossfadeGlobal` (e.g. "crossfade {seconds} s (global)") and its title variant
- [ ] 6.3 Add to `locales/en.json` under `drawer`: any strings needed for the ghosted/inherited crossfade indication in WaveformTrimmer

## 7. Specs

- [ ] 7.1 Spec delta for this change: `specs/cue-playback/spec.md` (MODIFIED) — created alongside this plan
- [ ] 7.2 On archive, merge the delta into `openspec/specs/cue-playback/spec.md`

## 8. Testing

- [ ] 8.1 Unit: `resolveCrossFade()` — per-track override wins, zero inherits global, absent global defaults to 0, null project defaults to 0
- [ ] 8.2 Unit: `scheduleCueTriggers()` schedules a crossfade when only the project default is set (per-track is 0)
- [ ] 8.3 Unit: `scheduleCueTriggers()` uses the per-track value when both are set
- [ ] 8.4 Unit: `playCue()` manual crossfade — outgoing cues fade and are removed, incoming cue fades in; cart items bypass crossfade; no crossfade when default is 0 or no other cues playing
- [ ] 8.5 `npm run typecheck` passes; `npm run test` passes (include new tests)
- [ ] 8.6 Manual: automatic transition between two cues with only global default set — audible crossfade
- [ ] 8.7 Manual: manual switch (click) between two playing cues with global default set — smooth fade, no click
- [ ] 8.8 Manual: per-track crossfade override still wins over global default
- [ ] 8.9 Manual: cart item trigger with global default set — fires immediately, no fade
- [ ] 8.10 Manual: ducking — outgoing cue with stop-all ducking does not kill the incoming cue during manual crossfade; incoming cue's ducking applies correctly
- [ ] 8.11 Manual: setting global default to 0 restores current (abrupt) behavior exactly
