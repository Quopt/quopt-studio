// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// Written by app/tools/catalogue.py; do not edit. One connector per kind of interface.
import { bls } from "./bls.js";
import { boc } from "./boc.js";
import { ckan } from "./ckan.js";
import { ilcbs } from "./ilcbs.js";
import { malaysia } from "./malaysia.js";
import { nasa } from "./nasa.js";
import { noaa } from "./noaa.js";
import { nyfed } from "./nyfed.js";
import { ods } from "./ods.js";
import { pxweb1 } from "./pxweb1.js";
import { singapore } from "./singapore.js";
import { socrata } from "./socrata.js";
import { statcan } from "./statcan.js";
import { treasury } from "./treasury.js";
import { unhcr } from "./unhcr.js";
import { usgs } from "./usgs.js";
export const KINDS = { bls, boc, ckan, ilcbs, malaysia, nasa, noaa, nyfed, ods, pxweb1, singapore, socrata, statcan, treasury, unhcr, usgs };
