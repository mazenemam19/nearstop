# Phase 0 result

Run `npm run phase0 -- --lines RE,S1 --cadence` on your own machine, then fill this in.

- Date and place:
- Feed size and age (section 1):
- Update rhythm (`--cadence`): every about ___ s. The plan assumed 10 s; one third-party source says 60 s.
- Trip ids found in the timetable, in the area (section 2): ___ %. Pass needs 95 % or more.
- Lines with live trips (RE, S1, your buses): 
- Cancelled trips in the feed: ___ (re-run during a disruption if zero)
- Stop numbers in the data (section 4): ___ % of stops. Close or identical stop pairs: ___
- The stops that cost you time (Technische Fakultät, Erlangen Süd): own coordinates? yes / no. Numbers? yes / no.

## Station screen check (step 3, by eye)

| Trip | Feed says | Screen says | Within about a minute? |
| --- | --- | --- | --- |
| | | | |
| | | | |
| | | | |

## VGN app, "alternative stops" setting

Does it already show lines that stop near the destination? yes / no. If yes, the value of this app is the trust label, the stop guidance and the portfolio story.

## Decision

- [ ] Pass: build on the live feed.
- [ ] Partial (buses missing): the VAG open departures API (key-free, per its open data page) is the candidate source. Not built.
- [ ] Fail: ship scheduled-only as a portfolio piece, or stop. Your call.
