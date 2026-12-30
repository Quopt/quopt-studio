<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Estimate ideal points

*Module `stats.ideal_points`. A left–right map of a parliament from its votes.*

## What this step does

From the votes of members on many motions, it places every member on one or two dimensions, such as left–right, so that members who vote alike are close together. It also gives, for every motion, where it splits the parliament (its cutting point) and how sharply. Give one row per member and motion with the vote: yea or nay; other values count as absent.

## The theory

### Spatial voting

The spatial model of voting places each member at an ideal point on a policy dimension and each motion at two outcomes: what happens if it passes and if it fails. A member votes for the outcome closer to their ideal point. On one dimension, every motion then has a cutting point: members on one side vote yea, on the other side nay (Poole & Rosenthal 1997).

### Ideal points and cutting lines

With two dimensions (for example economic left–right and progressive–conservative) the cutting point becomes a cutting line through the plane. A parliament whose votes are explained by one dimension is highly polarised along a single conflict.

### The item response model applied to votes

People do not vote perfectly by distance. The item response model, borrowed from test theory, gives the chance of a yea vote as Λ(β_j·x_i − α_j): x_i is member i's ideal point, β_j says how strongly motion j splits along the dimension (its discrimination, like a test item's), and α_j its difficulty; the cutting point is α_j/β_j (Clinton, Jackman & Rivers 2004). The step estimates all parameters together by maximum likelihood with mild normal priors, which keep near-perfect voters at a finite position. It starts from the principal components of the members' agreement matrix.

### Identification: anchors and reflection

The scale has no natural origin, unit or direction: shifting, stretching or flipping it explains the votes equally well. The step fixes the mean at 0 and the standard deviation at 1, and turns the scale so a member you name as the left anchor has a negative score. Two dimensions are also rotated to their principal axes; their direction remains a choice.

### Comparison with NOMINATE

W-NOMINATE (Poole & Rosenthal) uses a different link (a Gaussian utility) and is distributed under a licence this platform cannot include. The item response model gives very similar positions in practice; this step is built from the published model, not from NOMINATE's code.

### Fit

Correct classification is the share of votes the model predicts right. The aggregate proportional reduction in error (APRE) compares the model's errors with those of a naive model that predicts everyone votes with the majority on each motion: 0 means no better, 1 means perfect.

## Worked example

80 members with known positions and 250 motions, with 5 % absences and noisy votes. The estimated positions correlate above 0.97 with the true ones, the left anchor gets a negative score, and the model classifies as many votes right as the true model does, about 79 % (tested). With two dimensions, the distances between members match the true distances closely, up to a rotation.

## How to read the output

- **ideal_points**: per member the position on each dimension, the number of votes and the share predicted right. Chart dim1 (and dim2) with parties as colours.
- **motions**: per motion its discrimination, difficulty and cutting point, yea and nay counts and the share predicted right.
- **summary**: members and motions used, the unanimous motions and members with too few votes left out, correct classification, APRE and log-likelihood.

## Large files

The step reads the rows in blocks and forgets each block after use, so the file may be larger than the memory. The votes are read again in every round of the search. The positions of all people and motions stay in memory. There is no limit on the number of rows, and the step never takes a sample by itself.

## Pitfalls

- Unanimous and near-unanimous motions carry no information; they are left out.
- Strict party discipline makes all members of a party vote alike: the map then shows parties, not individuals.
- The dimension is whatever splits the votes most; naming it left–right is an interpretation.
- Members with few votes get unreliable positions; raise *min votes* if needed.

## References

- Clinton, J., Jackman, S., & Rivers, D. (2004). The statistical analysis of roll call data. *American Political Science Review*, 98(2), 355–370.
- Poole, K. T., & Rosenthal, H. (1997). *Congress: A political-economic history of roll call voting*. Oxford University Press.
- Poole, K. T. (2005). *Spatial models of parliamentary voting*. Cambridge University Press.
- Armstrong, D. A., Bakker, R., Carroll, R., Hare, C., Poole, K. T., & Rosenthal, H. (2021). *Analyzing spatial models of choice and judgment* (2nd ed.). CRC Press.
