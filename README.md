# Stochastic Conductor

Open [index.html](index.html) in a recent desktop browser. The built instrument works offline. Press Space to start and click the large Forte number to edit the orchestra.

## New performance tools

**Melody and Arpeggio** players develop a four-bar phrase automatically. Listen for the opening figure, a transposed answer alternating registers, two interleaved runs, then a return to the starting pitch class. Melody favors uneven rises and falls. Arpeggio favors straight, reversing and expanding runs. The players follow their group’s current pitch classes and retain their own rhythm and activity settings. Hold a harmony for eight bars to hear two phrases.

See [MILESTONES.md](MILESTONES.md) for milestones 6–14, worked examples, controls and remaining acceptance targets.

- **Form** schedules scenes and independent section rules. Try **Load 6-20 excursion**, apply and press Space.
- **Tree** shows two generations of alternatives. Audition or commit a path and bookmark favorite scores.
- **Configure → Permutations** maps rhythms, pitch classes and allocation rows or columns. Try coefficients `0 1 2` for x + 2x² modulo 16. Per-player Polynomial rhythms support cycles up to 64.
- **Session** selects MIDI devices, learns command notes and exports MIDI. Output and clock are opt-in. **Panic** stops playback and clears queued MIDI.
- **Novelty** favors unfamiliar moves. **Continuity** can learn your feature preferences locally. The Prism and Orbit patches add additive and FM synthesis.

## Conduct by sentiment

Every branching model uses the active KComplexExplorer preset to check harmonic transitions. When the field changes, its intersection with the current field must be nonempty and score above 1/3. Configure shows the shared Forte number and verdict before you apply an edit. Lab explains rejections. You can use Uniform, Novelty, Continuity or Boltzmann to rank the permitted moves without a destination sentiment target.

New performances start with **Sentiment** and the **fifth** KComplexExplorer preset. Open **Lab**, set **Sentiment target** from -100 to +100 and choose **Apply & resample**. The default +100 favors high predictions. Zero favors neutral predictions. Individual Forte rotations can score differently. In fifth, `6-20.00` scores +1 and `7-35.11` scores about -0.862.

Try a three-scene form with Mood values +100, 0 and -100. Enable Auto and use a decision interval shorter than each scene. Leave Forte blank for the later scenes to let the conductor choose the harmony. Use **End BPM** and **End density** to shape each transition.

Use **Import KComplexExplorer preset** in Lab to load another trained v1 export. **Use fifth** restores the bundled table. Save a personality or session to keep custom scores across reloads.

## Choose a harmony

Enter `7-35.11` for C major and press Enter, or choose an entry in the catalogue and set its rotation. The catalogue uses **ultra-mega-enumerator PCS12** conventions, including distinct A/B forms and lowercase z. Input is case-insensitive. A bare identifier selects rotation .00. Symmetric sets display their lowest equivalent rotation. The pitch buttons, interval vector and related sets all use the concrete realization.

Try `4-z15A.00`, then **Explore relations → Z-related** to visit a realization of 4-z29. Try **6-20 → Divide → Rotate** to distribute its pitches across the four sections. **Preview 2 bars** auditions edits. **Apply orchestra** commits immediately while stopped or queues the next bar while playing.

Each section can inherit pitches from another. Dimmed cells are excluded by the effective allocation. Under **Timing & relationships**, set a cycle of 5 with 2 Euclidean pulses for a pattern crossing bar lines. Choose a source musician, Canon and Previous bar for a full-bar echo. Delayed voices need an earlier bar to answer.

## Perform

- Space toggles playback. Escape stops and rewinds. **1–4** choose a move. Repeat the same choice to cancel it before scheduling. Headphones audition a candidate.
- **H** holds the current music and cancels pending moves. **A** toggles Auto, **R** resamples and **B** steps back. Click section names for player switches. M and S buttons mute and solo.
- **Lab** explains candidate costs and rejections. Set constraints, simulate draws or save a personality JSON independently of the orchestra. Continuity can learn from your choices if enabled. **Forget choices** clears the counts and disables learning.
- **Lab → Forks & lookahead** reopens a saved score or compares two paths of up to eight bars. Audition A and B, then conduct one. A new manual move, Hold or Resample cancels the remaining path.
- Record with the red button. **Session** saves and loads JSON, replays bar snapshots, exports stereo WAV and connects optional MIDI inputs. By default MIDI notes 60–63 choose moves, 64 toggles Hold and 65 resamples.
- WAV export uses the current volume and adds four seconds of effects tail. The offline render budget is five minutes and 24,000 events. Master gestures and mid-bar mix changes are outside the symbolic recording.

## Development

Use Node 22+, TypeScript 5.5+ and npm. Run `npm install` for development dependencies, then `npm test` to rebuild and run the headless tests. Commit the generated `conductor.js` and `conductor.d.ts` with source changes. Run `npm run catalogue` when updating PCS12, then rebuild. To regenerate from a compiled local checkout use `node catalogue.mjs ../ultra-mega-enumerator`.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the contracts, timing, tests and remaining validation.
