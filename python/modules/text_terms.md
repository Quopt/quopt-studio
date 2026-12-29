<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Analyse text

*Module `text.terms`. Word counts and keywords in open answers, reviews and titles.*

## What this step does

It counts the words and short phrases in a text column, leaving out words that say little (the, and, of), and finds per group the keywords that set the group apart. Typical use: the answers to an open survey question, per region or per satisfaction score; complaints per department; titles of policy documents per year.

## The theory

### Tokens and stop words

A text is split into words: runs of letters and digits, lower case, accents kept (één stays één). Words shorter than *min length* and plain numbers are left out. Stop words are frequent function words; the step has short lists for English, Dutch, German and French, and you can add your own (the name of your organisation, the subject of the question). Stemming (walk, walked, walking) is not done: words are counted as written.

### n-grams

A bigram is a pair of adjacent words ("late train"), a trigram three. Phrases often say more than single words ("not happy"). The step forms them within one text and never across a removed stop word, so "train was clean" gives no "train clean".

### TF-IDF

Raw counts favour words that are frequent everywhere. TF-IDF weighs a term's frequency in a group (tf, its share of the group's terms) by how rare it is among the groups: idf = ln((1 + G)/(1 + df)) + 1, with G groups and df the number of groups that use the term (Spärck Jones 1972; the smoothed form of scikit-learn). A term frequent in one group and absent in the others ranks highest. Without *group by* all texts are one group and the keywords are simply the most frequent terms.

## Worked example

Five comments, two about the bus and three about the train. For the bus: "The bus was late again." and "Late bus, late train!". After removing stop words (the, was, again) the words are bus, late, late, bus, late, train: *late* occurs 3 times (share 3/6) in 2 texts. "late bus" is a bigram (count 1). *late* does not occur in the train comments, so with two groups its idf is ln(3/2) + 1 = 1.41 and it is the bus group's top keyword.

## How to read the output

- **terms**: per group and term the count, its share of all words in the group, the number of texts it occurs in, and the number of words in the term.
- **keywords**: per group the *top* terms by TF-IDF, rank 1 first.
- Texts that are empty are skipped; the number of texts read is in the step's report.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. It keeps one count per item, so the memory grows with the number of different words and phrases, not with the number of rows. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Counts are not meanings: "not good" counts *good*. Look at the bigrams, and read a sample of the answers.
- Small groups give unstable keywords: a word used by one respondent can top the list. Raise *min count*.
- Choose the language of the texts: Dutch answers with the English list keep "de" and "het".
- Personal data in open answers (names, addresses) stay in the terms: check before you publish.

## References

- Spärck Jones, K. (1972). A statistical interpretation of term specificity and its application in retrieval. *Journal of Documentation*, 28(1), 11–21.
- Manning, C. D., Raghavan, P., & Schütze, H. (2008). *Introduction to information retrieval*, chapter 6. Cambridge University Press.
- Silge, J., & Robinson, D. (2017). *Text mining with R: A tidy approach*. O'Reilly.
