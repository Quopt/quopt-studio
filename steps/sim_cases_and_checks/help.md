<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Simulate cases and checks

*Module `sim.cases_and_checks`. Cases that grow until somebody sees them, checks that look for them and teams that handle them, day by day.*

## What this step does

It plays an organisation that has to catch something: fraud, false claims, wrong invoices. Every day new cases start and running ones grow. Checks look at the records of the departments and make a card for what passes their limit. Three lines work on the cards. The first line handles cases and builds new checks. The second line approves and tests those checks and handles confidential reports. The third line audits, and its findings get a deadline.

Everything specific is in tables, so you change the organisation without changing the step. The outputs fit other steps: *cards* goes to **Kanban board**, *places* to **Map by region**, *days* to **Chart**, and *summary* to **Replications** and **Design an experiment**.

The outcome is a story with plausible numbers. It is not a forecast of the losses of a real organisation, and no evidence about anyone.

## The theory

### What a check can see

A check does not know what is true. It adds up the units of one case within its look-back and makes a card when the sum reaches its *limit*. Two things hide a case: tries that stay under the limit, and records that are spread over two systems. With the setting *joined* at 0 a check with *split* sees only the larger of the two halves.

### Honest customers

Honest customers also reach the limit now and then. Each check looks at *honest_per_day* honest customers with sizes that follow an exponential distribution with mean *honest_mean*. The number that reaches the limit L on a day is Poisson with mean

honest_per_day × e^(−L / honest_mean)

A lower limit catches more, and hits more honest customers. That is the trade-off between false negatives and false positives.

### Work and waiting

A team works on its cards with the largest amount first. Each person has a number of hours a day and a few cards at once. Halfway a case the team waits a few days for an answer. A case is stopped after a quarter of the work, so a long queue costs money: the case keeps growing.

### Those outside adapt

A trick is chosen in proportion to its weight × (0.06 + p²), where p is the share of the hoped amount that the trick brought in lately. After *adapt_days* they notice how it went. When most tricks pay little, a new one starts. So a good check moves the problem as well as solving it.

### New checks

Two confirmed cases of the same kind, or a finding of audit, start the building of a check. Building faster costs more: the price grows with (20 / build_days)^0.38. The second line sends a part of the checks back once. It tests a live check after 45 days and asks for a higher limit when most of what it flags is honest.

### Two limits

The second line watches the confirmed loss and the number of honest customers hit, both over four weeks. Above *loss_limit* the first line borrows a person for four weeks. Above *honest_limit* the check that hits most honest customers gets a higher limit.

### Costs

Total cost = lost − recovered + wages + building + the value of honest customers who left. The amount saved is not part of it: it is what did not happen.

### Comparing choices

Fraud, honest customers, work and places each have their own random generator from the seed. Two runs with the same seed therefore meet mostly the same events, and their difference is mostly due to your change. Compare over many seeds, because one year is one draw.

## Worked example

One threat: 4 tries, one a day, 1 unit of 100 each. Its check looks back 14 days, has limit 3 and holds the order at once. The case starts on day 1. After the tries of day 1 and 2 the check has seen 2 units, below its limit, and 200 is lost. On day 3 the sum is 3: the check makes a card and holds the order before the third unit leaves. Lost: 200. Stopped: 2 units, 200.

## How to read the output

*summary* has the totals. *checks* tells per threat what it cost and whether its check worked: many honest cases next to few real ones means that the limit is too low. *days* has *lost_so_far* and *known_so_far*; the gap between the two is what nobody has seen yet. *log* tells the story in sentences.

Every case has a number, such as #12. It stands on its card and in the column *what* of *places*, so a map can show it at the circle (*Text on the map*). Cards of honest customers and unpaid bills get numbers from the same row, so a number does not tell what is true. When several cases come together on one card, they all take the number of that card.

## Large files

The input tables describe an organisation and are small; the step reads them whole. The run holds the cases that are running and the cards on the board, and a short row per case that is over. The results grow with the number of days and cases. There is no fixed limit on either. Turn *details* off when only the totals matter.

## Pitfalls

- One run is one possible year. Use Replications for a mean and an interval.
- The weights, sizes and values are your assumptions. Try other values before you trust a conclusion.
- A lower loss in the books can mean fewer cases or fewer cases that anyone saw. Look at *not_seen*.
- Without a row in *checks* a threat can only come to light by itself.

## References

- Institute of Internal Auditors (2020). *The IIA's Three Lines Model: An update of the Three Lines of Defense*.
- Association of Certified Fraud Examiners (2024). *Occupational Fraud 2024: A Report to the Nations*.
- Bolton, R. J., & Hand, D. J. (2002). Statistical fraud detection: A review. *Statistical Science*, 17(3), 235–255.
- Law, A. M. (2015). *Simulation Modeling and Analysis* (5th ed.). McGraw-Hill.
