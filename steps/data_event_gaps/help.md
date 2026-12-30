<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Measure the time between events

*Module `data.event_gaps`. Orders the events of every case and measures the time between them.*

## What this step does

An **event log** has one row per event: a case (an order, a ticket, a patient), what happened, and when. The step puts the events of every case in order of time, writes next to each event what came before it and how long that took, and adds up where the time goes.

## The theory

### Cases, events and time

These three columns are all a process needs. Together they show how work really flows, which often differs from how it is drawn: steps are skipped, repeated or done in another order. This is the idea behind **process mining**.

### The time is in the gaps

An event is a moment, so the time sits *between* events. The time from "received" to "checked" holds both waiting and working; a log with one moment per event cannot tell them apart. In offices and hospitals most of it is usually waiting.

### Where is the bottleneck?

Two views, and they can disagree:

- the **total** time of a step over all cases: where most time is spent, so where an improvement helps most;
- the **mean**, **median** or **90th percentile**: where a single case waits long. A rare step may be slow and still matter little in total.

### Median and 90th percentile

Waiting times are skewed: many short, a few very long. The mean is pulled up by those few. The median is what a typical case sees; the 90th percentile is what one in ten exceeds, and it is what people complain about.

### Paths

The **path** of a case is its events in order. A few paths usually cover most cases; the rare ones show rework and exceptions.

## Worked example

Case 1: receive on 1 January, check on 4 January, pay on 9 January. Case 2: receive on 2 January, pay on 5 January. The gaps are receive → check 3 days, check → pay 5 days, receive → pay 3 days. Total 11 days, of which check → pay is 45%. Case 1 lasts 8 days, case 2 lasts 3; there are two paths, each with half of the cases.

## How to read the output

- **data**: the log in order, with `event_number`, `previous_event` and `waited`; the first event of a case has no previous event and no wait.
- **steps**: one row per pair of events that follow each other, the largest total time first.
- **cases**: the duration and the path of every case.
- **paths**: how many cases follow each path.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It sorts the events per case. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Cases that are not finished look short. Leave them out, or compare only cases with the last event in them.
- Events on the same date without a time of day keep the order of the rows; their real order is not known.
- Weekends and holidays count: a wait from Friday to Monday is three days.
- Time zones are not converted; put all times in the same one first.

## References

- van der Aalst, W. M. P. (2016). *Process Mining: Data Science in Action* (2nd ed.). Springer.
- Little, J. D. C. (1961). A proof for the queuing formula L = λW. *Operations Research*, 9(3), 383–387.
