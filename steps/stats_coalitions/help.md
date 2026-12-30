<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Analyse coalitions and power

*Module `stats.coalitions`. Which coalitions can govern, and who really holds the power.*

## What this step does

Give the seats per party (and optionally each party's left–right position). The step lists the coalitions that reach a majority, marks the minimal winning ones (every party needed) and, with positions, the connected ones (neighbours on the left–right scale). It also computes each party's voting power with the Shapley–Shubik and Banzhaf indices, which often differ sharply from the seat shares.

## The theory

### Coalition theory

A coalition **wins** when its seats reach the quota, usually half the seats plus one. Riker (1962) argued that parties form **minimal winning** coalitions: no member can leave without the coalition losing, so no seats are wasted on a partner that is not needed. Axelrod (1970) added ideology: parties prefer **minimal connected** coalitions, of neighbours on the left–right scale with no party in between left out. The surplus (seats above the quota) and the range (left–right distance from the outermost partners) help compare options.

### Voting power is not seat share

A party's power is its ability to make the difference. With seats 49, 49 and 2 out of 100, any two parties together win: the small party is exactly as powerful as each big one. A party can also have seats and no power at all (a dummy) when it is never needed.

### Shapley–Shubik step by step

Line the parties up in every possible order and add them one by one. The party whose seats first push the total to the quota is pivotal in that order. The Shapley–Shubik index is the share of orders in which a party is pivotal (Shapley & Shubik 1954). The indices add up to 1.

### Banzhaf step by step

Count, for each party, the winning coalitions that would lose if that party left: its swings. The normalised Banzhaf index divides each party's swings by the total swings of all parties (Banzhaf 1965). Banzhaf counts coalitions, Shapley–Shubik counts orders; they usually agree on the ranking but not on the numbers.

The step computes both exactly, counting coalitions per number of parties and seat total, so a parliament of 25 parties is no problem.

## Worked example

The UN Security Council has five permanent members with a veto and ten others; a resolution needs nine votes including all five permanent members. As a weighted game (weights 7 and 1, quota 39), a permanent member's Shapley–Shubik index is 0.1963 and another member's 0.0019, although the latter hold two thirds of the seats; the normalised Banzhaf indices are 0.167 and 0.017 (tested). In a five-party parliament with 30, 25, 20, 15 and 10 seats, the indices equal a brute-force count over all 120 orders, and V + W (55 seats) is minimal winning but not connected when X sits between them.

## How to read the output

- **coalitions**: the winning coalitions, minimal winning ones first, with seats, surplus, connected and range.
- **power**: per party its seats, seat share and both power indices; compare the indices with the seat share.
- **summary**: quota and how many coalitions are minimal winning and connected.

## Pitfalls

- Power indices assume every coalition is equally likely; in reality some parties never govern together.
- Party discipline is assumed: a party votes as a block.
- Left–right positions are themselves estimates; connectedness can change with a small shift.
- A minimal winning coalition with a one-seat majority is fragile in practice.

## References

- Riker, W. H. (1962). *The theory of political coalitions*. Yale University Press.
- Axelrod, R. (1970). *Conflict of interest*. Markham.
- Shapley, L. S., & Shubik, M. (1954). A method for evaluating the distribution of power in a committee system. *American Political Science Review*, 48(3), 787–792.
- Banzhaf, J. F. (1965). Weighted voting doesn't work: A mathematical analysis. *Rutgers Law Review*, 19, 317–343.
- Felsenthal, D. S., & Machover, M. (1998). *The measurement of voting power*. Edward Elgar.
