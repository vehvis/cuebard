## Why

Crossfade in CueBard is currently per-track only: a cue crossfades into the next only when its own `crossFade` field is set above zero. Every other transition — automatic end-behavior chains on cues with `crossFade = 0`, and all manual cue switches (click, hotkey, MIDI, HTTP API) — is an abrupt cut. During a live show this is jarring: the operator must remember to set a crossfade on every single cue, and manual switches always click.

A project-level default crossfade removes that burden. Set it once, and every transition that doesn't have an explicit per-track override gets a smooth fade.

## What Changes

- Add an optional `defaultCrossFade` field (seconds) to the project file — a project-level setting, default absent/0 = disabled, fully backward compatible
- Resolution rule: `effectiveCrossFade = item.crossFade > 0 ? item.crossFade : project.defaultCrossFade`. A per-track value of `0` means "inherit the global default" — there is no per-track "explicitly disable" sentinel in v1
- **Automatic transitions** (end-behavior next/goto): `scheduleCueTriggers` uses the resolved crossfade instead of only `item.crossFade`, so cues without an explicit value now crossfade using the project default
- **Manual switching** (click, hotkey, MIDI, cart, HTTP API): when a new cue is manually triggered while others are playing and the resolved crossfade is > 0, the outgoing cues fade out and the incoming cue fades in over that duration instead of cutting
- **Cart items are excluded** from the global crossfade on manual trigger — they are one-shot effects and must fire with minimum delay. (Automatic crossfade already never applies to cart items.)
- **Ducking during manual crossfade**: the outgoing cue's ducking behavior is suppressed during the crossfade window; the incoming cue's ducking applies normally
- New "Playback" tab in `ControlConfigModal.vue` with a default-crossfade duration input
- Playlist rows and the waveform trimmer indicate when a cue is inheriting the global default

## Capabilities

### Modified Capabilities

- `cue-playback`: crossfade resolution now falls back to a project-level default; manual cue switches crossfade when a default is set; cart items are exempt from manual-switch crossfade

### No New Capabilities

This change extends the existing `cue-playback` capability. No new spec is introduced.

## Impact

- `app/types/project.ts` — `defaultCrossFade?: number` on `Project`; `resolveCrossFade()` helper
- `app/utils/migrations.ts` — `normalizeProject()` supplies the additive default (no schema bump)
- `app/composables/useProject.ts` — `defaultCrossFade` computed + `setDefaultCrossFade()` setter
- `app/composables/useAudioEngine.ts` — `scheduleCueTriggers()` uses resolved crossfade; `playCue()` gains manual-switch crossfade with ducking suppression and cart-item exemption
- `app/components/ControlConfigModal.vue` — new Playback tab with the duration input
- `app/utils/rowDisplay.ts` — behaviour chip shows "(global)" when inheriting the project default
- `app/components/WaveformTrimmer.vue` — ghosted crossfade region when inheriting the global default
- `locales/en.json` — new strings (other locales fall back to English)
- **No new npm dependencies**
- Project file gains one optional top-level field — backward compatible; older builds ignore it
