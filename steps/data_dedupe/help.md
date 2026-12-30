<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Find duplicate records

*Module `data.dedupe`. Finds rows of one table that are the same record, also when spelled differently.*

## What this step does

It compares the rows of one table on the **columns** you choose (name, address, city) and finds the rows that describe the same record. With **exact** matching the values must be equal once case, accents and punctuation are removed; with **similar** matching they must be alike at or above a **threshold**. Matches are joined into groups, and one row per group stays: the **most complete**, the **first** or the **last**. You get the cleaned table, a list of every group to check, and a summary.

## The theory

### Record linkage

Finding duplicates that are spelled differently is called *record linkage* or *entity resolution* (Christen, 2012). It has three parts: make the values comparable (standardise), decide which pairs to compare (blocking) and decide when a pair is the same record (a similarity and a threshold). This step does all three in their simplest robust form.

### Standardising

Before comparing, every text is put in lower case, accents are removed ("é" becomes "e"), punctuation becomes a space and the **ignore words** are left out ("bv", "ltd", "the"). "Jansen B.V." and "jansen bv" then become the same. Numbers are compared exactly.

### Similarity of a record

Each column gets a similarity between 0 and 1. **Jaro-Winkler** counts matching letters near each other and rewards a shared start: good for names. **Levenshtein** counts the edits (insert, delete, change a letter) relative to the length. **Token set** compares the words regardless of order, so "Bank of Holland" and "Holland Bank" match. The record similarity is the mean over the columns that both rows fill; an empty value neither helps nor hurts.

### Blocking

Comparing every pair of n rows takes n(n−1)/2 comparisons: half a million for a thousand rows, fifty billion for 300,000. **Block on** columns that duplicates share exactly, such as a postcode or a birth date: only rows in the same block are compared. Set *max pairs* when you want the step to stop, and ask for a block, above a number of comparisons you choose.

### Groups and chains

When A is like B and B is like C, the step puts A, B and C in one group, even if A and C are not alike on their own (single linkage). That finds records with several spellings, but a threshold set too low can chain different records together. Check the groups table, starting with the largest groups.

### Which row stays

*Most complete* keeps the row with the most filled columns, which usually keeps the most information. *First* and *last* follow the row order: sort by date first if the newest should stay.

## Worked example

Names: "Jansen BV", "JANSEN bv", "Janssen BV", "Pietersen". With similar matching on name, Jaro-Winkler, threshold 0.9 and ignore word "bv": the first two become "jansen" and are equal; "janssen" against "jansen" has a similarity of 0.97, so all three form one group; "pietersen" stays alone. The result has two records; the groups table lists the three Jansen rows with their similarity to the kept one.

## How to read the output

- **data**: one row per record, in the original order.
- **groups**: every row of a group with duplicates: *group*, *group_size*, *kept* (1 for the row that stays), *similarity* to that row and the original *row* number. Review this before you trust the result.
- **summary**: rows, records, rows removed, groups, pairs compared and the threshold.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. Rows in the same block of *block on* are compared a portion at a time. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of comparisons unless you set *max pairs* yourself. Without *block on* the time grows with the square of the number of rows: 100,000 rows give 5 billion pairs.

## Pitfalls

- A threshold that is too low merges different people with similar names; start at 0.9 and look at the groups.
- Two people can share a name and a city: add a column that tells them apart (birth date, address).
- Without blocking a large table is slow; the step stops and asks for block columns.

## References

- Christen, P. (2012). *Data Matching: Concepts and Techniques for Record Linkage, Entity Resolution, and Duplicate Detection*. Springer.
- Winkler, W. E. (1990). String comparator metrics and enhanced decision rules in the Fellegi-Sunter model of record linkage. *Proceedings of the Section on Survey Research Methods*, American Statistical Association, 354–359.
