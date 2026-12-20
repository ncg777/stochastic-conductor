# Stochastic Conductor · milestones 6–14

These are independently testable increments beyond the original five phases. Each row distinguishes the working slice from the next acceptance target. The initial delivery runs from a local file and needs no service or account.

| Milestone | Available in this build | Next acceptance target |
| --- | --- | --- |
| 6 · MIDI performance | Input and output selection, hot-plug refresh, note learning for 11 commands, channel per musician, outgoing clock, Panic, SMF export | Measure jitter on physical hardware, follow an external clock, add CC, program and bend lanes |
| 7 · Combinatorial composition | Ranked partitions with custom section sizes, Lehmer and polynomial maps, Z-related branches, row and column permutations | Enumerate K-complex paths and constrained rhythm completions |
| 8 · Section autonomy | Four independent policies with seeded intervals, probabilities and inherited pitch restrictions | Support arbitrary ensemble trees and per-node proposal models |
| 9 · Long-term form | Up to 32 ordered scenes, explicit harmonic arrivals, bar-by-bar tempo and density ramps, scene sentiment targets, optional loop and four-bar preview | Plan a constrained route between arrivals, support nonlinear curves and nested phrases |
| 10 · Synthesis | Prism additive and Orbit FM patches, using the live and WAV voice definitions | Benchmark polyphony, add editable modulation, granular voices and sends |
| 11 · Tree navigation | Two interactive generations, path previews, commitment, fork recall and 32 persistent bookmarks | Pan and zoom a larger graph, lock properties and find paths to bookmarked scores |
| 12 · Model ecosystem | KComplexExplorer Sentiment, Novelty, Uniform, Boltzmann and Continuity, with explanations, Worker search and reusable personalities | Add a validated declarative scoring language and compare models against saved pools |
| 13 · Local preference learning | Opt-in pairwise ranking over six features, visible coefficients, reset and session persistence | Evaluate predictions against held-out ratings, track model confidence and optional explicit feedback |
| 14 · Autonomous performance | Seeded looping scenes, independent section changes, Auto and manual intervention in one session | Validate hours of continuous playback and add long-form capture, recovery and richer environments |

## Play a first performance

1. Open Form, load **6-20 excursion**, then apply. This loads 24 bars at 48 and 36 BPM. The starting fields are 6-20, 4-z15A, 4-z29B.02 and 6-20.
2. Turn Auto off to hear the specified arrivals without intervening proposals. Press Space. Enable Auto for variations between arrivals. Try the Novelty model and a four-bar decision interval.
3. Select Tree. Choose a colored first move or one of its descendants. Hear auditions the selected sequence. Conduct commits it. An intervening live decision invalidates the old tree. Reopen Tree to refresh.
4. Bookmark a score and save a Session. Loading restores the scores, bookmark list, form, mapping and preferences. The timeline restarts. MIDI devices and clock transmission require explicit selection.

## Polynomial and ranked transformations

In Configure, expand **Permutations**. Select a target. Enter coefficients in ascending degree, separated by spaces or commas. For example, `0 1 2` means

$$P(x)=x+2x^2 \pmod n.$$

The order displayed is the image of positions 0 through n−1. Source x moves to destination P(x). Signed safe integers are accepted. Horner evaluation reduces after every step. All n outputs must be distinct. For example, `0 0 1` collides modulo 16. The **Draw** button tries a non-affine permutation before falling back to a simpler one. This interactive draw is unseeded. Live proposals and section rules use the performance seed.

| Target | Modulus | Effect |
| --- | --- | --- |
| Rhythm | 16 | Relocate stored sixteenth-note onsets in one or all sections |
| Pitch classes | 12 | Map concrete pitches and move their allocation columns with them |
| Allocation columns | Current cardinality | Keep the field, move membership among its sorted pitches |
| Allocation rows | 4 | Reassign pitch masks while keeping section names, instruments and parents |
| Musician → Timing → Polynomial | Cycle length 1–64 | Play the first Amount images in each cycle, carrying phase through bar lines |

For a seven-step cycle, use `0 0 0 0 0 1` and Amount 3. The images of 0, 1 and 2 are 0, 1 and 4 modulo 7. Activity can thin later hits. Following another player supersedes a musician's independent rhythm.

Lehmer ranks count from zero through n! − 1. Balanced rank counts lexicographic words assigning sorted pitches to four labeled sections. For 6-20 the multiplicities are (2, 2, 1, 1), so the rank range is 0–179. Parent intersections can invalidate a permutation. Review the matrix before applying.

For unequal rows, set **Row sizes** to four positive counts in matrix order. For example, `3 1 1 1` on 6-20 gives 120 allocations ranked 0 through 119. Every pitch goes to exactly one section, so all four parents must be Orchestra. Manual matrix edits can still overlap.

## KComplexExplorer scoring

The bundled fifth table stores the 4,096 raw predictions from `fifth.kcomplex-preset.json` by pitch mask. Each canonical Forte key includes the rotation and any A/B suffix. Import reads `preset.snapshot.predictedSentimentScores` and requires a complete table of finite numbers in [-1, 1]. Labels, model weights and training history stay outside the instrument. Imported personalities and sessions include the custom name and predictions.

All models share one transition rule. For distinct fields A and B, compute the bitwise intersection of their concrete pitch masks. Reject an empty intersection even though fifth gives the empty set +1. Otherwise require the intersection score to exceed 1/3, the positive class in KComplexExplorer. For example, 6-20.00 can move to 7-35.11 because their common field 4-20.04 scores +1, even though 7-35.11 scores about -0.862.

The rule covers proposals, manual changes, recalled scores, each path edge and scene arrivals. A rejected arrival keeps the current field while the scene clock and arrangement continue. Unchanged fields, isolated draft previews, initial session loading and recorded playback do not require a transition check.

For the Sentiment model only, given destination prediction s and target T, the proposal cost is `abs(s - T/100) + 0.15 * operatorCost`. The first finalist comes from harmony when possible. The others compete across all remaining families using the usual exploration and diversity settings. Auto samples the finalists by weight. Open a proposal in Lab to see the score and cost contributions. Scores reflect the preset's preferences for pitch collections. Changes to rhythm, register or orchestration alone keep the same prediction.

## Timing and precedence

Mood overrides the Lab target for the duration of a scene. A blank restores the Lab value. Allowed explicit arrivals still take priority. Optional end tempo and density interpolate linearly at bar boundaries, rounded to integers. The first bar uses the starting values and the last reaches the endpoints. A single bar uses only the start. An inherited starting tempo tracks the transport.

Applying a form restarts its own timeline on the next planned bar and clears queued choices. A scene sets the field at entry. If existing row masks cannot cover the destination, all sections receive the full field. BPM 0 inherits the transport. Density multiplies each section's activity and clips to 20–100. A one-shot form stops scheduling arrivals after its final bar. Section rules continue until disabled.

The conductor evaluates manual moves and accepted paths before scenes, then Auto. Manual and path bars postpone form progression. Hold and editing freeze the timeline. Section variations are computed from the base score and the seeded section interval. They never accumulate mutations in the score history. Bookmarks store the underlying score. Recording captures the actual arranged bar, tempo, previous-note memory and mix.

## MIDI

Session → Connect MIDI requests permission. If the request fails, the dialog explains the cause. Select one input, all inputs or Off. Select an output explicitly. The output starts with the next scheduled bar. Close Session to perform. In Learn mode, clicking a command then playing a note reassigns the note and removes a duplicate assignment. Device routing stays local to the running page.

Configure sets each musician's channel from 1–16. Zero disables their MIDI output. Default routing reserves four channels per section. Multiple musicians on the same channel and pitch share the loudest simultaneous attack. A retrigger ends an earlier note. MIDI releases are capped at bar boundaries. Master mute silences Web Audio only. Section switches affect MIDI and clear pending output until the next bar. Preview stays on the internal synth.

Send clock emits Start, 24 ticks per quarter and Stop. Chrome's MIDIOutput may lack clear(), so the router retains cancellable packets until due. Timer jitter and background throttling apply. Panic stops transport, drops future packets and sends sustain off, all notes off and all sound off on used channels. Session → Export MIDI writes a format 0 file at 480 ticks per quarter with tempo changes and recorded section mix. It requires no device or permission.

## Preference model

With learning enabled, manual card commitments update a normalized feature vector for shared tones, pitch distance, onset displacement, register, texture and repetition. A pairwise logistic update compares the selected move with each unselected alternative. Weights decay by 0.996 per update and are bounded to [−2, 2]. Continuity adds the learned contribution and family-count bias. The Lab shows the coefficients. Turning learning off retains them without training or applying them. Forget choices clears both kinds of history. No data leaves the browser.

## Verification

- `npm test` rebuilds the offline bundle and checks the mathematics, scheduling, sessions, model behavior, MIDI bytes and form precedence.
- `node tests/browser.cjs` exercises the offline instrument and WAV bounce.
- `node tests/studio.cjs` exercises polynomial editing, tree paths, forms, mock MIDI devices, panic, export, reload and narrow dialogs.
- Browser scripts require Playwright and Chrome. Set PLAYWRIGHT_PATH to use a local Playwright installation. Simulated ports cannot verify driver behavior, real clock timing or an external synth.

