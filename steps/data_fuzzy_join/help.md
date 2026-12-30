<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Join on similar text

*Module `data.fuzzy_join`. Joining tables whose names are spelled differently.*

## What this step does

It joins two tables on a name column when the names do not match exactly: "Utreht" against "Utrecht", "Gemeente Den Haag" against "Den Haag", "Súdwest-Fryslân" against "Sudwest Fryslan". Each row of the left table gets the most similar row of the right table, if the similarity is at least the threshold. The step also lists the approximate matches, lowest first, so you can check them.

## The theory

### Cleaning first

Both names are cleaned before they are compared: lower case, accents removed (é → e), punctuation and hyphens become spaces, double spaces go. Words you list under *ignore words* (gemeente, municipality, bv, ltd) are left out. Many "different" names are equal after this step; they get similarity 1.

### Levenshtein

The Levenshtein distance is the least number of single-character insertions, deletions and substitutions that turn one text into the other ("kitten" → "sitting" takes 3). The similarity is 1 − distance / length of the longer text: 1 − 3/7 = 0.57.

### Jaro–Winkler

Jaro counts the characters the two texts share within a small window, and how many of those are out of order. Winkler (1990) adds a bonus for a common start, up to four characters, because typos are rarer at the start of a name. It suits short names such as people and places: "martha" and "marhta" score 0.961.

### Token set

The token set similarity compares the sets of words: the shared words, plus each side's other words. If all words of one name occur in the other ("den haag" in "gemeente den haag") it is 1; otherwise the best Levenshtein similarity among the combinations. Word order does not matter.

### Blocking

Comparing every left name with every right name takes left × right comparisons. With *blocking* on, only names that start with the same character are compared, which is many times faster but misses a typo in the first letter. Above three million comparisons the step asks you to turn blocking on or filter first.

## Worked example

Left: Den Haag, s-Hertogenbosch, Utreht, Groningen, Atlantis. Right: 's-Gravenhage, 's-Hertogenbosch, Utrecht, Groningen, Gemeente Den Haag, with ignore word *gemeente*, method token set, threshold 0.85. Den Haag matches "Gemeente Den Haag" exactly after cleaning (1.0); s-Hertogenbosch and Groningen match exactly; Utreht matches Utrecht at 0.86; Atlantis has no match. The summary shows 3 exact, 1 approximate, 1 not matched. Note that "'s-Gravenhage" is never matched to Den Haag: these are two names for one city, which no spelling measure finds. Use a code list for those.

## How to read the output

- **data**: the left columns, the right columns (a clashing name gets _right), and *similarity*.
- **matches**: approximate matches, lowest similarity first: check the top of this list.
- **summary**: how many rows matched exactly, approximately or not at all.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The names are compared a portion at a time. There is no limit on the number of rows, and the step never takes a sample by itself. Every different name of the left table is compared with those of the right table that share pieces of text, so the time grows with the product of the two.

## Pitfalls

- A low threshold gives wrong matches ("Hengelo" and "Hengevelde" share much); a high threshold misses real ones. Look at the *matches* table and adjust.
- Each left row takes the single best match; two left rows can match the same right row.
- When codes exist (CBS municipality codes, chamber of commerce numbers), join on the codes with *Join tables*: that is exact.
- Municipalities merge and get new names: a name from 2015 may not exist in 2025.

## References

- Levenshtein, V. I. (1966). Binary codes capable of correcting deletions, insertions, and reversals. *Soviet Physics Doklady*, 10(8), 707–710.
- Winkler, W. E. (1990). String comparator metrics and enhanced decision rules in the Fellegi–Sunter model of record linkage. *Proceedings of the Section on Survey Research Methods*, American Statistical Association, 354–359.
- Christen, P. (2012). *Data matching: Concepts and techniques for record linkage, entity resolution, and duplicate detection*. Springer.
