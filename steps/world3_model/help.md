<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# World3 (one step)

*Module `sim.world3`. The World3 model of *The Limits to Growth* in one step: five coupled sectors, 1900 to 2100.*

This step runs the same model as the five sector steps plus *Solve World3*, but in one go. Read the page of **Solve World3** for the theory; this page only adds when to use which.

## One step or sectors?

- **One step**: simplest; change constants in its *constants* parameter, for example `{"nruf2": 0.5}`.
- **Sector steps plus solver**: each sector's constants and tables are visible and editable in their own step, and the run can be stepped and explained per sector. The model file `world3.qs` uses this form.

Both give the same numbers, checked in the regression tests against PyWorld3, an independent implementation.

## References

- Meadows, D. L. et al. (1974). *Dynamics of Growth in a Finite World*. Wright-Allen Press.
- Quopt Studio ADR-0020 (World3 rebuilt as a Quopt Studio model).
