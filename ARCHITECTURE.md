# Stochastic Conductor — architecture and roadmap

## Milestones 6–14

[MILESTONES.md](MILESTONES.md) tracks the delivered scope, further acceptance targets and controls. The original phase 1–5 design remains below.

| Module | Responsibility |
| --- | --- |
| [midi.ts](midi.ts) | MIDI permissions and ports, mapping, cancellable packet queue, clock transmission and SMF serialization |
| [permutations.ts](permutations.ts) | Bijection validation, polynomial sampling, mapping editor and shared onset transformation |
| [form.ts](form.ts) | Multiset ranking, balanced allocation, scene scheduling and independent seeded section variations |
| [performance.ts](performance.ts) | Manual and path precedence, scene entry, form position and recording of realized sections |
| [branches.ts](branches.ts) | Polynomial, Z-relation and partition proposals, Novelty scoring and optional pairwise learning |
| [app.ts](app.ts) | Two-generation tree, bookmarks, form editor, MIDI routing and persistence |

Session schema 2 adds optional form, bookmarks, MIDI note mappings, channel assignments and preference coefficients. Absent fields use compatible defaults. Audio devices are never auto-selected on load. Recorded notes are regenerated from the realized bar score. Changes to the proposal pool can change future branches from a previously saved seed.

## Current implementation

The Web Audio instrument runs from disk with no runtime network dependencies. TypeScript compiles a classic script. [build.cjs](build.cjs) wraps the engine in a factory so a Blob Worker and the UI can instantiate the same implementations without fetching modules. Keep [app.ts](app.ts) last in [tsconfig.json](tsconfig.json). The generated [conductor.d.ts](conductor.d.ts) publishes the SC namespace contracts. The original roadmap and acceptance criteria follow this implementation report.

### 1. Performance and replay

[performance.ts](performance.ts) owns decisions, score revisions, queue, Hold, bounded path history, random seeds and previous musical material. Snapshots freeze shared objects and copy history arrays. Each resample increments the revision. A manual selection wins at a boundary, followed by an accepted continuation, then Auto. Editing suspends decisions. An empty pool or a failed scorer leaves the current score playing. [app.ts](app.ts) handles DOM, recording and hardware input.

[sound.ts](sound.ts) separates Clock, Renderer and Transport. The transport polls every 22 ms with a 105 ms horizon and drains remaining onsets before scheduling another window. A generation token invalidates callbacks after stop. Lab reports skipped events plus late boundaries, peak scheduled sources and sources outstanding at inspection time. Each synth patch may use multiple sources. Stop fades the old buses and schedules source termination. The ended callback removes each source from the count.

Session schema 2 pins planner 2, random generator 1 and model registry 1. Version 1 migration restores positional random stream IDs and legacy chord doubling. Other algorithm versions are rejected. The recording stores bar seed, tempo, window index, score, effective mix and prior notes needed by delayed links and voice leading. Replay bypasses decisions. Loading restores the score and starts a new timeline. The active queue and effect tails are transient. Limits are 128 previous scores, 128 fork nodes, 8,192 recorded bars and 320 MB per imported JSON file.

### 2. Interchangeable models

[branches.ts](branches.ts) enumerates four operator families. It checks score validity, duplicates, an operator magnitude ceiling, minimum common tones, recent score exclusion and an evaluation budget. [score.ts](score.ts) defines score data, bounds and the seeded generator. The shared parameter schema is exported as `bounds`. Model IDs, versions, supported controls and feature contributions are in `models`.

Uniform assigns equal weight. Boltzmann uses the initial operator cost. Continuity sums weighted symmetric nearest pitch and onset distances, octave movement, texture changes, recent pitch-set repetition and an inverse common-tone term. Boltzmann and Continuity use exp(−cost/T) with T = 0.07 + 0.0093 × exploration. Shortlisting prefers different families and discounts repeated pitch sets. Auto probabilities are conditional on that shortlist. Lab simulations repeat 1,000 seeded draws on the displayed shortlist.

Learning defaults off. Only a committed manual card increments a family count and trains the pairwise ranker detailed in the milestones. Continuity adds 0.25 × (largest count − family count) / (4 + total counts) to its cost. Counts travel with session JSON and can be erased. Personality files store the model, exploration and constraints independently of learning or patches.

### 3. Harmony, allocation and windows

[catalogue.mjs](catalogue.mjs) awaits PCS12.init(), reads getForteChordDict(), resolves base entries with parseForte() and checks every transposition against PCS12. The generated [catalogue.ts](catalogue.ts) stores 352 base forms including the empty set. [harmony.ts](harmony.ts) indexes all 4,096 masks. The empty set is excluded from playback. A/B forms remain distinct. The first equivalent rotation is canonical. Subset and superset tests use strict containment of concrete masks. Z-relations match all six interval counts and exclude the same T/I class.

[controls.ts](controls.ts) edits a draft. A row is a 12-bit concrete mask. Parent intersections form a recursive hierarchy over four output sections. Every row must remain nonempty and the union must cover the field. Changing harmony preserves common assignments and gives new pitches to all rows. Compound edits commit only after full validation.

[planner.ts](planner.ts) uses stable musician IDs and separate random streams. The planner evaluates one four-beat window at a time. Independent cycles span 1–64 sixteenth notes. Euclidean uses modular accumulation, Walsh uses parity of the bitwise product with row index, Sparse gates grid positions and Free adds continuous offsets. Activity can thin subsequent hits. Free timing still uses a bounded bar window. Voice leading chooses a nearby octave for each allocated pitch against the preceding bar. It is a local heuristic.

Immediate followers are evaluated in dependency order. Imitation copies timing, Canon offsets a beat, Response moves first-half calls into the second half. Previous bar reads committed notes and gives Canon a full-bar delay. Followers map pitches to their section and register. Immediate cycles are rejected. Delayed cycles may start silently.

### 4. Browser extensions

[extensions.ts](extensions.ts) renders PCM16 stereo at 44.1 kHz with OfflineAudioContext and the same Synth definitions. Rendering stops at a five-minute input budget or 24,000 events and includes four seconds of tail. The Lab wavetable is an isolated two-second AudioWorklet prototype. Adoption as a main patch awaits listening and cost measurements. MIDI connection is explicit and uses the existing buttons. Unsupported capabilities report availability in their dialogs.

### 5. Extensions and research

Version 1 contracts cover Behaviour, Operator, Scorer, Renderer and the declarative personality format. The app accepts data files only. A Worker is a scheduling boundary and does not establish trust in third-party executable code.

Forks retain an ID, parent ID, title and score. Reopening a node creates a child of that node. Ancestors can expire from the bounded history. Lookahead compares two paths of 1–8 windows. Sample uses weighted proposals, Index tries up to 32 direct nonempty bit masks per step, Grammar uses two repeating family sequences and Evolution uses a four-draw tournament with up to eight mutations. These are exploratory strategies. The Worker times out after 2.5 seconds, can be cancelled, and discards stale results. Preview uses a separate graph, local memory and seeds. Live playback continues, so the actual future bar seed may advance during comparison.

## Verification

- `npm test` rebuilds and exercises the catalogue, legacy fixture, planner, models, scheduler, trajectories and coordinator.
- With Playwright and Chrome installed, `node tests/browser.cjs` checks the offline file URL at laptop and phone widths, playback, paths, constraints, session exchange and non-silent WAV data.
- `node tests/endurance.cjs` runs Chrome for 30 minutes using real audio-context time and prints timing and source diagnostics. Pass a duration in seconds for a shorter run. Both browser scripts accept PLAYWRIGHT_PATH for a local Playwright installation. These checks cannot measure physical latency or subjective sound quality.

## Original roadmap

The milestones below retain the design targets and acceptance checks for reference. The implementation notes above document current behavior and limits.

### 1. Protect live playback and replay

- Extract a headless performance coordinator from `app.ts`. Give it explicit commands for choosing, cancelling, holding, resampling and advancing a bar. Expose a read-only snapshot to the UI.
- Give scores revision IDs. Reject stale candidates and ensure manual choices take precedence over automatic proposals at the same boundary.
- Separate clock and renderer interfaces from the transport. Add a mock renderer, scheduler lateness counters and a count of outstanding voices.
- Version the planner, random generator and session schema. Preserve version 1 fixtures and define migration or explicit incompatibility handling.

**Acceptance check.** Replay a saved fixture through the mock renderer and compare exact event lists. Test rapid stop and restart, delayed callbacks, tempo changes, overlapping previews and queue cancellation. Run a live 30-minute foreground performance and report late events, peak voice count and remaining voices after stop.

### 2. Make stochastic models interchangeable

- Separate candidate enumeration, hard constraints, feature extraction, scoring and sampling. Keep a stable model ID, version, parameter schema and supported controls for each model.
- Add common-tone count, pitch-class distance, onset displacement, register movement and recent repetition as inspectable features. Replace fixed costs incrementally and retain the original scorer for comparison.
- Add magnitude limits, novelty memory and diversity-aware selection. Set explicit evaluation budgets and a safe fallback when constraints reject every candidate.
- Extend the Lab with score contributions, rejection reasons and seeded simulations. Save model settings as reusable musical personalities independent of patches.

**Acceptance check.** Run two models against the same pool and seed. Explain each ranking from visible features. Contradictory constraints should keep the current music playing and show why no move qualified.

### 3. Expand harmony, rhythm and orchestration

- Add a verified Forte catalogue with tests across transpositions and inversions. Support subset, superset, complement, Z-relation and interval-vector navigation.
- Introduce stable musician IDs and recursive ensembles with inherited constraints. Put pitch allocation in a binary matrix whose rows represent ensembles and columns represent concrete pitch classes.
- Add row rotation and reflection, common-tone preservation and register-aware voice leading. Validate compound moves atomically.
- Add imitation, canon and call-and-response relationships. Require acyclic immediate dependencies and read delayed relationships from committed material.
- Generalize the planner to bounded time windows for polymeter, Euclidean and Walsh rhythms, sparse textures and unmetered passages.

**Acceptance check.** Redistribute 6-20 among four sections while preserving aggregate coverage. Audition a delayed canon, reject an instantaneous dependency cycle and reproduce the accepted performance from a recording.

### 4. Extend the browser instrument

| Capability | Proposed approach | Reason to add it |
| --- | --- | --- |
| WAV export | Render recorded events through an `OfflineAudioContext` using shared voice definitions | Export a performance with a defined effects tail |
| Custom synthesis | Prototype an `AudioWorklet` for granular or wavetable DSP | Adopt only when listening tests and measured CPU cost justify it |
| Larger proposal pools | Run bounded searches in a Worker with revision checks and cancellation | Keep expensive searches away from scheduling and input |
| Hardware control | Map optional Web MIDI inputs to existing conductor commands | Enable hands-on performance while keeping keyboard and touch usable |

**Acceptance check.** Open the basic instrument directly from disk with networking disabled. Verify playback, branching and session exchange. Features that need a secure origin, browser support or device permission should explain their availability without blocking the core instrument.

### 5. Support extensions and research

Publish versioned contracts for behaviours, operators, models and renderers after the built-in implementations exercise them. Start with declarative presets. Treat executable third-party plugins as a separate trust decision. A Worker alone does not sandbox untrusted code.

Add a navigable history of forks, isolated multi-bar previews and bounded lookahead. Explore directly sampled combinatorial indices, formal grammars and evolutionary models behind explicit time and memory budgets. Any learned preferences should be opt-in, inspectable and resettable.

**Acceptance check.** Reopen a historical fork, compare two speculative continuations and commit one without changing the live performance during evaluation. A failed or slow model must leave playback and manual control available.


