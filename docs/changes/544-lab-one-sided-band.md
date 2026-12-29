# Draw the lab reference band for one-sided ranges (#544)

Issue: [#544](https://github.com/sirloinbh/health-log/issues/544)

## Purpose

When a test has only an upper or only a lower limit and every result lies outside it, the trend chart drew no range. The open side was filled with the lowest or highest result, so the band ended before it began.

## Changes

- `frontend/src/lab-trend.ts`: the chart's edges come from the results and the known limits, and an open side of the range runs to that edge.

## Verification

- `frontend/src/lab-trend.test.ts`: an upper-only range with all results above it, and a lower-only range with all below it.
- Real Chrome at 390x844 and 1440x900 against a scratch database with invented results (2026-12-30): the band is drawn in both cases and reaches the bottom or the top of the chart.
- The full `npm run check` was not run locally, because the PC is short of memory. CI runs the full set.

## Limits

- The part outside the results is a tenth of the chart's span, so the band is thin when every result is far from the limit.
