# Voice module: evaluation report

Date: 2026-12-12. Status: **preliminary**. The module meets the accuracy targets on public
recordings. It has not been validated with the Osmo Pocket 3 or on the AWS server.

## Chosen settings

`threshold = 0.45`, `margin = 0.07`, 2 agreeing decisions out of the last 3.

The brief suggested starting at 0.30. At that value, 2.7 to 4.7 % of stranger clips received a name.
0.45 is the lowest tested value with no false accept in any series.

## 1. Public voices (LibriSpeech, read English)

Each series: 5 enrolled people, up to 10 strangers, 1 wearer, clips of 4 to 7 s. Every clip goes
through `LiveRecognizer`, like the real stream.

| Measure | Target | Clean A | Clean B | Crowd noise (10 dB SNR) | Very quiet voices |
|---|---|---|---|---|---|
| True accept | >= 85 % (quiet) | 43/43 | 47/50 | 39/43 | 43/43 |
| Wrong name given | ~ 0 | 0/43 | 0/50 | 0/43 | 0/43 |
| False accept (strangers) | < 2 % | 0/85 | 0/75 | 0/85 | 0/85 |
| Wearer announced | ~ 0 | 0/10 | 0/10 | 0/10 | 0/10 |
| Speech start to event, median | < 2.5 s | 2.02 s | 2.08 s | 2.05 s | 2.02 s |
| Speech start to event, p95 | - | 2.56 s | 2.79 s | 3.71 s | 2.46 s |

Delays are in audio time; add about 0.2 s of computing. The noise and quiet series reuse the clips
of series A, so they are not additional independent evidence.

### Choice of the threshold

| Threshold | True accept, clean (A+B) | False accept, clean (A+B) | True accept, noise | False accept, noise |
|---|---|---|---|---|
| 0.25 | 90/93 | 14/160 | 43/43 | 14/85 |
| 0.30 | 90/93 | 6/160 | 43/43 | 4/85 |
| 0.35 | 90/93 | 2/160 | 42/43 | 0/85 |
| 0.40 | 90/93 | 2/160 | 41/43 | 0/85 |
| **0.45** | **90/93** | **0/160** | **39/43** | **0/85** |
| 0.50 | 90/93 | 0/160 | 38/43 | 0/85 |
| 0.55 | 88/93 | 0/160 | 29/43 | 0/85 |

## 2. Real voices, live (laptop microphone)

2 people enrolled (P1, P2), plus the wearer. One run each.

| Test | Result |
|---|---|
| P1 speaks alone, 30 s | Announced about 2.5 s after listening started; never taken for P2 |
| P2 speaks alone, 30 s | Announced about 2.6 s after listening started; never taken for P1 |
| Stranger speaks alone, 30 s | No name (highest similarity 0.34) |
| Conversation: wearer, P1, wearer, P2 | Both announced in the right order, wearer always ignored. **Slow: about 7 s for P1 and 4 s for P2** |

The order of speakers in the conversation was planned, not checked against a recording.
P1 and P2 have similar embeddings (cosine 0.49). When their scores are close the module stays
silent, which avoids a wrong name but delays the announcement.

## 3. Speed and memory (development PC, CPU)

- 3.2 to 4.2 times faster than real time, using about 1 core, while other programs were running.
- Peak memory: about 400 MB in use, 980 MB reserved. The limit in the brief is 1 GB.
- The AWS server (ARM64, 2 GB shared with the other services) has **not** been measured.

## Known limitations

- **Osmo audio is untested.** Distance, wind and AAC compression may require a new threshold.
- **Small samples.** Zero errors on 160 clips is compatible with a real rate of up to about 2 %,
  more because clips from the same person are not independent.
- LibriSpeech is read English, with enrollment and test from the same source. Expect lower results
  in French or Tunisian Arabic conversation.
- **The 2.5 s target is met in the median case, not always**, especially with noise or similar voices.
- At least 2 s of speech is needed: a simple "Hi!" is not enough to announce a name.
- People speaking at the same time are not separated; the module normally stays silent.
- Relatives with similar voices may be missed often.

## Differences from the brief

| Change | Reason |
|---|---|
| Threshold 0.45 instead of 0.30 | Too many false accepts |
| First decision at 1.5 s, then every 0.5 s (3 decisions), then every 1 s | 2 s + 1 s could not meet the 2.5 s target |
| Extra check for two speakers at enrollment | Comparing to the median misses two people speaking for similar durations |
| Automatic gain before speech detection | A quiet enrollment went from 7.3 s to 17.3 s of detected speech |

## Reproduce

`python voice/evaluate.py --dataset <folder>` prints all the measures of section 1 for a dataset.
The public clips were cut from LibriSpeech `dev-clean-2` (openslr.org/31) and are not in the
repository. Personal recordings are not included either.
