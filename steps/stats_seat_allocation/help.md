<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Allocate seats

*Module `stats.seat_allocation`. From votes to seats, with the disproportionality it causes.*

## What this step does

Given a table of parties and their votes, it hands out the *seats* with the chosen **method**: D'Hondt, Sainte-Laguë, largest remainder with a Hare or Droop quota, or the Dutch Tweede Kamer rules. You can add a **threshold** (a minimum share of the votes) and **list combinations**. *seats* gives each party's votes, seats and shares; *summary* the Gallagher index and the effective number of parties; *steps* shows which party won every seat and why.

## The theory

### Two families of electoral formulas

**Highest averages**: divide each party's votes by a series of divisors and give the seats to the largest quotients. D'Hondt divides by 1, 2, 3, … and favours large parties a little; Sainte-Laguë divides by 1, 3, 5, … and is closer to proportional. **Largest remainder**: work out a quota (Hare: votes / seats; Droop: votes / (seats + 1), rounded down, + 1), give each party as many seats as it has full quotas, and the seats left over to the largest remainders.

### The Dutch Tweede Kamer

The quota (*kiesdeler*) is the number of valid votes divided by 150. A party below one quota gets no seat: that is the threshold, about 0.67 %. Each party gets one seat per full quota; the seats left over (*restzetels*) go one at a time to the party with the highest average, votes / (seats so far + 1). List combinations were abolished in 2017; a tie is decided by lot.

### Thresholds

A legal threshold (5 % in Germany) keeps very small parties out. The votes for them are "wasted" and the other parties gain seats, which makes the result less proportional.

### List combinations

Parties that combine their lists compete as one list for the seats, then share the combination's seats among themselves. Small parties gain because their remainders are added up.

### Measuring disproportionality

The **Gallagher index** is √(½ Σ (vote % − seat %)²): 0 is perfectly proportional; the Netherlands usually scores about 1, the United Kingdom 10 to 20. The **effective number of parties** of Laakso and Taagepera is 1 / Σ share²: two equal parties give 2, one dominant party close to 1.

## Worked example

Parties A, B, C and D have 100,000, 80,000, 30,000 and 20,000 votes; 8 seats. D'Hondt quotients (in thousands): 100 (A), 80 (B), 50 (A), 40 (B), 33.3 (A), 30 (C), 26.7 (B), 25 (A): A 4, B 3, C 1, D 0. Sainte-Laguë gives A 3, B 3, C 1, D 1, and so does Hare (quota 28,750; remainders 0.48, 0.78, 0.04 and 0.70). With 10 seats under the Dutch rules the quota is 23,000: D falls below it; full seats A 4, B 3, C 1; the two remainder seats go to A (100,000 / 5 = 20,000) and B (80,000 / 4 = 20,000).

## How to read the output

*seats*: per party votes, vote_pct, seats, seat_pct and passed_threshold, largest first. *summary*: seats, votes, quota, parties with seats, the Gallagher index and the effective number of parties by votes and by seats. *steps*: seat number, the party, its quotient (highest averages) or remainder, and the rule.

## Pitfalls

- Use valid votes per party only: blank and invalid votes do not count for the quota.
- A tie is broken here by more votes, then by name; real elections draw lots. The steps table marks a tie.

## References

- Gallagher, M. (1991). Proportionality, disproportionality and electoral systems. *Electoral Studies*, 10(1), 33–51.
- Laakso, M., & Taagepera, R. (1979). "Effective" number of parties. *Comparative Political Studies*, 12(1), 3–27.
- Kieswet, chapter P (distribution of seats). The Netherlands, in force since 2017.
- Tweede Kamer. *Stemmen tellen: hoeveel zetels krijgt iedere partij?* https://www.tweedekamer.nl/zo-werkt-de-kamer/verkiezingen-en-kabinetsformatie/stemmen-tellen-hoeveel-zetels-krijgt-iedere
