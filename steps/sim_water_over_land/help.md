<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Water over land

*Module `sim.water_over_land`. A flood over a real landscape, shown as a film in 3D.*

## What this step does

It takes the settings of a flood, checks them, and gives per moment what drives the water. There are three kinds. On a *coast* the sea rises with the tide, a storm surge and waves. In a *breach* a river stands high behind a dike and a gap grows. In a *valley* rain falls on the hills and runs off to the stream.

The film is made by the *water block* of a story, which belongs to this step. It calculates in your browser how the water flows over the height map in the model, and draws every moment as soon as it is there. Moving a slider starts a new calculation. A run takes from half a minute to some minutes, depending on the computer.

## The theory

### The shallow water equations

Water that is much wider than deep can be described by its depth and its two speeds per square of land. Two laws hold: no water is lost, and the speed changes by slope, pressure, friction and wind. The block solves these equations on a grid, in small time steps that keep water from skipping a square. Water over uneven ground follows the scheme of Chen and Noelle, so a lake at rest stays at rest and a dry hill stays dry.

### Friction

The roughness of Manning, *n*, tells how much the ground slows the water: about 0.03 for a river bed, 0.05 for grass, 0.1 for shrubs and trees.

### Coast

The still water level is sea level rise + surge + tide. Waves that break on a reef push the water up further. At Majuro the highest level of the waves was measured as 0.33 × breaking height − 0.14 m. Half of that is steady in the model, the rest comes in slow swings.

### Breach

The surge on the river follows a rule of thumb: 0.0033 × wind speed², over about two days. The dike breaks at high water, after 6 hours. The gap grows fast at first and then slower, as in the formula of Verheij and Van der Knaap, and has its full width after 12 hours. It is shut in one hour.

### Valley

Rain fills the room that is left in the soil, as fast as the soil can take it up. What does not fit runs off. The ground low along the stream has little room and runs off first, as in the idea behind TOPMODEL.

## Worked example

A coast with 0.5 m sea level rise, 0.8 m tide, 0.1 m surge and waves of 4 m. At high water, after 6 hours, the still water stands at 0.5 + 0.8 + 0.1 = 1.4 m above mean sea level. The waves add at most 0.33 × 4 − 0.14 = 1.18 m, so the highest level at the shore is 2.58 m.

## How to read the output

*drive* has a row per moment: the level of the sea or river, the width of the gap, or the rain per hour. *settings* has the values that are used. What the water does on the land is not a table of this step: the water block shows it, and the assistant reads it there.

## Large files

This step reads only the few rows of the settings, whole. The size of the calculation is that of the landscape in the model: every square of the map takes part in every time step. The film keeps all its pictures in memory, 4 bytes per square per picture. There is no fixed limit; a finer map takes more memory, and twice as fine takes about eight times as long.

## Pitfalls

- A model of a flood is as good as its height map. A wall or a culvert that is not on the map does not exist for the water.
- Compare settings with each other. Do not read from the film which house floods.
- A good result for one flood that really happened does not prove that other settings are right.

## References

- Chen, G., & Noelle, S. (2017). A new hydrostatic reconstruction scheme based on subcell reconstructions. *SIAM Journal on Numerical Analysis*, 55(2), 758–784.
- Merrifield, M. A., Becker, J. M., Ford, M., & Yao, Y. (2014). Observations and estimates of wave-driven water level extremes at the Marshall Islands. *Geophysical Research Letters*, 41(20), 7245–7253.
- Verheij, H. J. (2003). *Aanpassen van het bresgroeimodel in HIS-OM*. WL | Delft Hydraulics.
- Beven, K. J., & Kirkby, M. J. (1979). A physically based, variable contributing area model of basin hydrology. *Hydrological Sciences Bulletin*, 24(1), 43–69.
