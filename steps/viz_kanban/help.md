<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Kanban board

*Module `viz.kanban`. Tasks as cards in columns, now or at every moment of a story.*

## What this step does

It draws a table with tasks as a board. Every task is a card in the column of its status, with a title, a note, a bar for how far it is, the owner, the due date and an amount. A *lane* column gives several boards below each other, for example one per team. The number above a column counts all its cards, also those that are not drawn.

With a *moment* column the table is a log: a row for every change of a card. The board then follows the time bar of the story. Cards appear, move to the next column and leave.

## The theory

### A board shows work in progress

Kanban comes from the production lines of Toyota: a card stands for a piece of work, and its column tells how far it is. A board makes visible what a list hides. A column that keeps growing is a bottleneck. Cards that stay in one column wait for something.

### Little's law

In a steady process the mean number of cards equals the arrival rate times the mean time in the process: L = λ × W. A board that fills up with the same arrivals tells that work takes longer.

### From changes to a board

The step puts the changes in order of moment and keeps the last state of every card. A card with an empty status leaves the board. Per moment it writes out only the columns in which something changed: at most *max cards* cards, and the count of all. The page takes per column the last state up to the chosen moment.

### The order in a column

Without *sort* the card that came into the column last is on top. A change of its progress does not move it. With *sort* the highest number is on top, then the card that came last.

## Worked example

Three changes: on day 1 card A is *To do*, on day 2 card B is *To do*, on day 3 card A is *Done*. The board of day 2 has B above A in *To do* with count 2. The board of day 3 has B in *To do* and A in *Done*, with count 1 each. A fourth change on day 5 with an empty status for A takes it off the board.

## How to read the output

*board* has the cards that are drawn, with their *place* in the column. *counts* has per lane and column the number of cards, their mean % done and their total amount. With moments both tables have a row for every change, not for every moment.

## Large files

The step reads the table in blocks. With moments it sorts the changes on disk when they do not fit in memory. It holds the cards that are on the board at one moment and forgets a card that leaves. Memory therefore follows the size of the board, not the number of rows. The result goes to the page whole: it grows with the number of moments and the cards drawn per column. There is no fixed limit; choose fewer *max cards* or whole weeks as moments when the page becomes slow.

## Pitfalls

- A card that never leaves makes the last column grow for ever. Give it an empty status some time after it is done.
- Without *moment* a card may occur once. When it occurs more often, its last row counts.
- *Late* is only marked when the due day and the moment are both dates or both numbers. Without a moment the card is compared with today.

## References

- Ohno, T. (1988). *Toyota Production System: Beyond Large-Scale Production*. Productivity Press.
- Anderson, D. J. (2010). *Kanban: Successful Evolutionary Change for Your Technology Business*. Blue Hole Press.
- Little, J. D. C. (1961). A proof for the queuing formula L = λW. *Operations Research*, 9(3), 383–387.
