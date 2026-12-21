<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Group similar rows

*Module `ml.cluster`. k-means and hierarchical clustering, with the silhouette to choose k.*

## What this step does

It groups rows that are alike over several number columns into clusters, without a target to learn from, and describes each cluster by its size and averages.

## The theory

### Unsupervised learning and distance

There is no right answer to learn from: the step looks for structure. "Alike" means close in Euclidean distance over the chosen columns. A column in euros next to one in percentages lets the euros decide everything, so the columns are **standardised** first (mean 0, sd 1) unless they share a unit.

### k-means step by step

1. Pick k starting centres (k-means++: spread out at random).
2. Assign each row to the nearest centre.
3. Move each centre to the mean of its rows.
4. Repeat 2–3 until nothing changes.

It minimises the within-cluster sum of squares; ten starts are tried and the best kept. It finds round clusters of similar size.

### Hierarchical clustering

Start with every row as its own cluster and merge the two closest clusters again and again (Ward: the merge that increases the within-cluster sum of squares least) until k remain. The merge tree is the dendrogram.

### Choosing k

The **elbow**: the within-cluster sum of squares always falls with k, but beyond the right k it falls slowly. The **silhouette** of a row is (b − a)/max(a, b), with a the mean distance to its own cluster and b to the nearest other cluster; near 1 is well placed, near 0 on a border. With k 0, the k from 2 to 10 with the highest mean silhouette is taken.

## Worked example

180 points around three centres (0, 0), (6, 6) and (0, 8) with spread 0.7: the silhouette is highest at k = 3 (about 0.8), and the three clusters are the three clouds, each with 60 points and means close to the centres.

## How to read the output

- *data*: `cluster` 1 is the largest cluster; rows with a missing value get none.
- *profiles*: size and means per cluster, and the overall mean: describe a cluster by where it differs from the overall mean.
- *choice*: `within_ss` (plot it against k for the elbow) and `silhouette`.

## Pitfalls

- Clustering always finds clusters, also in data without groups: a silhouette below about 0.25 means there is little structure.
- k-means assumes round clusters of similar size; long or nested shapes are cut wrongly.
- Results depend on the chosen columns and their scaling.

## References

- MacQueen, J. (1967). Some methods for classification and analysis of multivariate observations. *Proceedings of the 5th Berkeley Symposium*, 1, 281–297.
- Arthur, D., & Vassilvitskii, S. (2007). k-means++: the advantages of careful seeding. *Proceedings of SODA*, 1027–1035.
- Ward, J. H. (1963). Hierarchical grouping to optimize an objective function. *JASA*, 58(301), 236–244.
- Rousseeuw, P. J. (1987). Silhouettes: a graphical aid to the interpretation and validation of cluster analysis. *Journal of Computational and Applied Mathematics*, 20, 53–65.
