// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// This file is part of Quopt Studio. It is dual licensed. You may use it
// under the terms of:
//   - the GNU Affero General Public License, version 3, as published by the
//     Free Software Foundation (see the LICENSE file), or
//   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
//
// This program is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
// FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
//
//
// Answers of the sources of open-data.js in the shape they had on 2026-12-22, shortened, for
// open-data.test.mjs and the browser test test/browser/data_sources.mjs. answer(url, init)
// gives an object (JSON) or a text; CASES says per source what to look for and what must come out.

const IL_FILE = "db9f1595-c5e5-442f-8686-c180b19d6f01", CL_FILE = "00000000-0000-0000-0000-0000000000a1", CL_CLOSED = "00000000-0000-0000-0000-0000000000c1", TN_FILE = "00000000-0000-0000-0000-0000000000b1";
const SG = "d_0070f1e8524205b7ed1316aa044ab3af";

// Rows of the source index, for the sources that are searched there.
export const INDEX = [
  ["STATCAN", "17100005", "Population estimates on July 1, by age and gender", "", "1971", "2026", [0]],
  ["MALAYSIA", "cpi_headline", "Monthly CPI by Division (2-digit)", "", "2000", "2026", [1]],
  ["SINGAPORE", SG, "Resident Households by Monthly Household Income", "", "", "", [2]],
  ["ILCBS", "2,1", "Population: Population, by Population Group", "", "", "", [0]],
];

// words -> table -> title; filter; the head and the first lines of the CSV; version (or none).
export const CASES = {
  PSA: { words: "population children", table: "3E/CH/0013E3D11B0.px", title: "Population of children by Age and Sex", filter: { Age: ["0"] }, head: "Age,Age_title,Sex,Sex_title,value", first: ["0,Under 1,1,Male,10", "0,Under 1,2,Female,11"], version: "2026-06-23T07:55:12" },
  GEOSTAT: { words: "population", table: "Demography/Population/1-3-population by city.px", title: "Population as of 1 January by cities", filter: {}, head: "city,city_title,year,year_title,value,status", first: ["0,Tbilisi,0,2025,1200.5,", "0,Tbilisi,1,2026,,.."], version: "2026-11-05T17:22:25" },
  STATCAN: { words: "population age", table: "17100005", title: "Population estimates on July 1, by age and gender", filter: { Geography: ["1"], start: ["2024"] }, head: "Geography,Geography_title,Gender,Gender_title,period,value,scalar_factor", first: ["1,Canada,1,Total,2024,41162593,0", "1,Canada,1,Total,2025,41608982,0"], version: "2026-09-23T08:30" },
  BOC: { words: "exchange rates", table: "FX_RATES_DAILY", title: "Daily exchange rates", filter: { series: ["FXUSDCAD", "FXEURCAD"], start: ["2026-12-21"] }, head: "date,series,series_title,value", first: ["2026-12-21,FXUSDCAD,USD/CAD,1.4394", "2026-12-21,FXEURCAD,EUR/CAD,1.5405"], version: "2026-12-21" },
  MALAYSIA: { words: "CPI", table: "cpi_headline", title: "Monthly CPI by Division (2-digit)", head: "date,index,division", first: ["1980-01-01,40.2,overall", "1980-02-01,40.4,overall"], version: "2026-12-22 09:44" },
  SINGAPORE: { words: "household income", table: SG, title: "Resident Households by Monthly Household Income", filter: {}, head: "Thousands,Total,Condominiums", first: ["Total,1225.3,171.0", "\"Below $1,000\",130.1,"], version: "2026-11-19T15:56:31+08:00" },
  ILCBS: { words: "population", table: "2,1", title: "Population: Population, by Population Group", filter: { series: ["3763"], start: ["2026-10"] }, head: "series,series_title,frequency,unit,period,value", first: ["3763,Population De Jure · At End of Period · Total (Month),Month,Thousands,2026-11,10323", "3763,Population De Jure · At End of Period · Total (Month),Month,Thousands,2026-10,10310.3"], version: "2026-12-20" },
  HKMA: { words: "interbank", table: "er-ir/hk-interbank-ir-endperiod", title: "Hong Kong interbank interest rates, end of month", head: "end_of_month,ir_overnight,ir_1m", first: ["2026-11,4.2,4.4", "2026-10,4.1,"], version: "2026-11" },
  UNHCR: { words: "refugees", table: "population", title: "Refugees, asylum seekers, internally displaced and stateless people", filter: { origin: ["SYR"], asylum: ["all"], start: ["2024"], end: ["2024"] }, head: "year,coo_iso,coa_iso,refugees,oip", first: ["2024,SYR,ALB,34,", "2024,SYR,DZA,8742,"] },
  NASA: { words: "month", table: "monthly", title: "Weather and sunshine at a place, by month", filter: { latitude: ["52.1"], longitude: ["5.2"], parameter: ["T2M"], start: ["2024"], end: ["2024"] }, head: "latitude,longitude,month,T2M", first: ["52.1,5.2,2024-01,2.94", "52.1,5.2,2024-02,"] },
  NOAA: { words: "52.1, 5.2", table: "global-summary-of-the-month/NLM00006260", title: "Climate by month, weather station NLM00006260", filter: { measure: ["TAVG", "PRCP", "SNOW"], start: ["2025"], end: ["2025-02"] }, head: "station,name,date,TAVG,PRCP", first: ["NLM00006260,\"DE BILT, NL\",2025-01,4.0,49.1", "NLM00006260,\"DE BILT, NL\",2025-02,4.5,64.7"], },
  USGS: { words: "earthquakes", table: "earthquakes", title: "Earthquakes: time, place, depth and magnitude", filter: { start: ["2025-01-01"], end: ["2025-01-31"], min_magnitude: ["6"] }, head: "time,latitude,longitude,depth,mag,place", first: ["2025-01-07T01:05:16.000Z,28.6,87.4,10,7.1,\"Dingri, China\""] },
  TREASURY: { words: "debt", table: "v2/accounting/od/debt_to_penny", title: "Debt to the Penny", filter: { start: ["2026-12-17"] }, head: "record_date,tot_pub_debt_out_amt,note", first: ["2026-12-17,39000000000000.10,", "2026-12-18,39000000000001.20,x"], version: "2026-12-18" },
  NYFED: { words: "SOFR", table: "sofr", title: "Secured Overnight Financing Rate (SOFR)", filter: { start: ["2026-12-17"] }, head: "effectiveDate,type,percentRate", first: ["2026-12-17,SOFR,4.17", "2026-12-18,SOFR,4.18"], version: "2026-12-18" },
  BLS: { words: "unemployment", table: "LNS14000000", title: "Unemployment rate, United States, seasonally adjusted (%)", filter: { start: ["2010"], end: ["2020"] }, head: "series,series_title,year,period,date,value", first: ["LNS14000000,\"Unemployment rate, United States, seasonally adjusted (%)\",2010,M01,2010-01-01,4.1", "LNS14000000,\"Unemployment rate, United States, seasonally adjusted (%)\",2020,M01,2020-01-01,4.1"] },
  CDC: { words: "deaths", table: "9bhg-hcku", title: "Provisional COVID-19 Deaths by Sex and Age", filter: { sex: ["Female"] }, head: "state,sex,covid_19_deaths", first: ["Ohio,Female,12", "Utah,Female,"], version: "1695825811" },
  QATAR: { words: "mortality", table: "under-five-years-mortality-rate", title: "Under-five mortality rate", filter: {}, head: "year,gender,value", first: ["2023,\"Total, both\",5.5", "2024,Total,5.1"], version: "2026-11-25T11:07:42+00:00" },
  DATAGOVIL: { words: "תשלומים", table: IL_FILE, title: "תשלומים 2018", filter: {}, head: "יעוד,סכום", first: ["דיור,100", "לימודים,200"], version: "2019-01-21T07:25:33" },
  CHILE: { words: "poblacion", table: CL_FILE, title: "Población: Por comuna", filter: { comuna: ["Arica"] }, head: "comuna,personas", first: ["Arica,221364"], version: "2025-07-21T21:18:22" },
  TUNISIA: { words: "barrages", table: TN_FILE, title: "Barrages", filter: {}, head: "nom,stock", first: ["Sidi Salem,120.5"], version: "2026-01-05T10:00:00" },
};

const px = (id, dims, value, status) => ({ class: "dataset", id, size: id.map((d) => Object.keys(dims[d]).length), dimension: Object.fromEntries(id.map((d) => [d, { label: d, category: { index: Object.keys(dims[d]), label: dims[d] } }])), value, ...(status ? { status } : {}) });
const series = (id, geo) => `<generic:Series><generic:SeriesKey><generic:Value id="Geography" value="${geo}"/><generic:Value id="Gender" value="1"/></generic:SeriesKey><generic:Attributes><generic:Value id="SCALAR_FACTOR" value="0"/><generic:Value id="UOM" value="249"/></generic:Attributes><generic:Obs><generic:ObsDimension value="2024"/><generic:ObsValue value="41162593"/></generic:Obs><generic:Obs><generic:ObsDimension value="2025"/><generic:ObsValue value="41608982"/></generic:Obs></generic:Series>`;
const il = (obs) => ({ id: 3763, time: { name: "Month" }, data: { name: "Original Data" }, unit: { name: "Thousands" }, path: { level1: { name: "Population" }, level2: { name: "Population, by Population Group" }, level3: { name: "Population De Jure" }, level4: { name: "At End of Period" }, name_id: { name: "Total" } }, update: "2026-12-20", obs });
const treasuryRows = [{ record_date: "2026-12-17", tot_pub_debt_out_amt: "39000000000000.10", note: "null" }, { record_date: "2026-12-18", tot_pub_debt_out_amt: "39000000000001.20", note: "x" }];
const sofr = [{ effectiveDate: "2026-12-18", type: "SOFR", percentRate: 4.18 }, { effectiveDate: "2026-12-17", type: "SOFR", percentRate: 4.17 }];
const ckanOf = (list) => (u) => {
  const action = u.pathname.split("/").at(-1), q = u.searchParams, all = list.flatMap((p) => p.resources.map((r) => ({ ...r, package_id: p.id })));
  const ok = (result) => ({ success: true, result });
  if (action === "package_search") return ok({ count: list.length, results: list });
  if (action === "package_show") return ok(list.find((p) => p.id === q.get("id")));
  if (action === "resource_show") return ok(all.find((r) => r.id === q.get("id")));
  const r = all.find((x) => x.id === q.get("resource_id")), want = JSON.parse(q.get("filters") ?? "{}");
  const rows = r.rows.filter((x) => Object.entries(want).every(([k, v]) => v.includes(x[k])));
  return ok({ total: rows.length, fields: [{ id: "_id", type: "int" }, ...Object.keys(r.rows[0]).map((id) => ({ id, type: "text" }))], records: q.get("limit") === "0" ? [] : rows.map((x, i) => ({ _id: i + 1, ...x })) });
};
const pack = (id, title, license_id, resources) => ({ id, title, license_id, organization: { title: "Ministry" }, notes: title, resources: resources.map((r) => ({ datastore_active: true, ...r })) });

const ROUTES = [
  ["https://openstat.psa.gov.ph/PXWeb/api/v1/en/DB", (u, init) => u.search ? [{ id: "0013E3D11B0.px", path: "/3E/CH", title: "Population of children by Age and Sex", published: "2019-02-04T17:14:00" }]
    : init?.method === "POST" ? px(["Age", "Sex"], { Age: { 0: "Under 1" }, Sex: { 1: "Male", 2: "Female" } }, [10, 11])
      : u.pathname.endsWith(".px") ? { title: "Population of children by Age and Sex", variables: [{ code: "Age", text: "Age", values: ["0", "1"], valueTexts: ["Under 1", "1"] }, { code: "Sex", text: "Sex", values: ["1", "2"], valueTexts: ["Male", "Female"] }] }
        : [{ id: "0013E3D11B0.px", type: "t", text: "Population of children", updated: "2026-06-23T07:55:12" }]],
  // Georgia answers JSON-stat 1.0: the ids and sizes inside "dimension".
  ["https://pc-axis.geostat.ge/PXWeb/api/v1/en/Database", (u, init) => u.search ? [{ id: "1-3-population by city.px", path: "/Demography/Population", title: "Population as of 1 January by cities" }]
    : init?.method === "POST" ? { dataset: { status: { 1: ".." }, dimension: { id: ["city", "year"], size: [1, 2], city: { label: "city", category: { index: { 0: 0 }, label: { 0: "Tbilisi" } } }, year: { label: "year", category: { index: { 0: 0, 1: 1 }, label: { 0: "2025", 1: "2026" } } } }, value: [1200.5, null] } }
      : u.pathname.endsWith(".px") ? { title: "Population as of 1 January by cities", variables: [{ code: "city", text: "city", values: ["0"], valueTexts: ["Tbilisi"] }, { code: "year", text: "year", values: ["0", "1"], valueTexts: ["2025", "2026"] }] }
        : [{ id: "1-3-population by city.px", type: "t", updated: "2026-11-05T17:22:25" }]],
  ["https://www150.statcan.gc.ca/t1/wds/rest/getCubeMetadata", () => [{ status: "SUCCESS", object: { productId: "17100005", cubeTitleEn: "Population estimates on July 1, by age and gender", cubeStartDate: "1971-01-01", nbDatapointsCube: 308448, releaseTime: "2026-09-23T08:30", dimension: [{ dimensionPositionId: 2, dimensionNameEn: "Gender", member: [{ memberId: 1, memberNameEn: "Total" }] }, { dimensionPositionId: 1, dimensionNameEn: "Geography", member: [{ memberId: 1, memberNameEn: "Canada" }, { memberId: 2, memberNameEn: "Ontario" }] }] } }]],
  ["https://www150.statcan.gc.ca/t1/wds/sdmx/statcan/rest/data/DF_17100005/1.", (u) => { if (u.search !== "?startPeriod=2024") throw new Error(`key ${u.href}`); return `<?xml version='1.0'?><message:GenericData><message:DataSet>${series(1, 1)}</message:DataSet></message:GenericData>`; }],
  ["https://www.bankofcanada.ca/valet/lists/groups/json", () => ({ groups: { FX_RATES_DAILY: { label: "Daily exchange rates", description: "Daily average exchange rates" }, BOND: { label: "Bond yields", description: "" } } })],
  ["https://www.bankofcanada.ca/valet/groups/FX_RATES_DAILY/json", () => ({ groupDetails: { name: "FX_RATES_DAILY", label: "Daily exchange rates", description: "Daily average exchange rates", groupSeries: { FXUSDCAD: { label: "USD/CAD" }, FXEURCAD: { label: "EUR/CAD" } } } })],
  ["https://www.bankofcanada.ca/valet/observations/", () => ({ seriesDetail: { FXUSDCAD: { label: "USD/CAD" }, FXEURCAD: { label: "EUR/CAD" } }, observations: [{ d: "2026-12-21", FXUSDCAD: { v: "1.4394" }, FXEURCAD: { v: "1.5405" } }] })],
  ["https://api.data.gov.my/data-catalogue", () => ({ meta: { last_updated: "2026-12-22 09:44" }, data: [{ date: "1980-01-01", index: 40.2, division: "overall" }, { date: "1980-02-01", index: 40.4, division: "overall" }] })],
  [`https://api-production.data.gov.sg/v2/public/api/datasets/${SG}/metadata`, () => ({ code: 0, data: { datasetId: SG, name: "Resident Households by Monthly Household Income", format: "CSV", lastUpdatedAt: "2026-11-19T15:56:31+08:00", managedBy: "Singapore Department of Statistics", columnMetadata: { order: ["c_1", "c_2", "c_3"], map: { c_1: "Thousands", c_2: "Total", c_3: "Condominiums" } } } })],
  ["https://data.gov.sg/api/action/datastore_search", () => ({ success: true, result: { fields: [{ id: "_id" }, { id: "Thousands" }, { id: "Total" }, { id: "Condominiums" }], total: 2, records: [{ _id: 1, Thousands: "Total", Total: "1225.3", Condominiums: "171.0" }, { _id: 2, Thousands: "Below $1,000", Total: "130.1", Condominiums: null }] } })],
  ["https://apis.cbs.gov.il/series/data/path", () => ({ DataSet: { Series: [il([{ TimePeriod: "2026-11", Value: 10323 }])], paging: { last_page: 1 } } })],
  ["https://apis.cbs.gov.il/series/data/list", (u) => { if (!u.searchParams.has("last") && u.searchParams.get("startPeriod") !== "10-2026") throw new Error(`period ${u.href}`); return { DataSet: { Series: [il([{ TimePeriod: "2026-11", Value: 10323 }, { TimePeriod: "2026-10", Value: 10310.3 }])], paging: { last_page: 1 } } }; }],
  ["https://api.hkma.gov.hk/public/market-data-and-statistics/monthly-statistical-bulletin/er-ir/hk-interbank-ir-endperiod", () => ({ header: { success: true }, result: { records: [{ end_of_month: "2026-11", ir_overnight: 4.2, ir_1m: 4.4 }, { end_of_month: "2026-10", ir_overnight: 4.1, ir_1m: null }] } })],
  ["https://api.unhcr.org/population/v1/population/", () => ({ maxPages: 1, items: [{ year: 2024, coo_iso: "SYR", coa_iso: "ALB", refugees: 34, oip: "-" }, { year: 2024, coo_iso: "SYR", coa_iso: "DZA", refugees: 8742, oip: "-" }] })],
  ["https://power.larc.nasa.gov/api/temporal/monthly/point", () => ({ properties: { parameter: { T2M: { 202401: 2.94, 202402: -999, 202413: 11.44 } } }, header: { fill_value: -999 } })],
  ["https://www.ncei.noaa.gov/access/services/search/v1/data", () => ({ results: [{ boundingPoints: [{ coordinates: [4.9, 52.4], type: "point" }], startDate: "1951-01-01T00:00:00", endDate: "2026-09-30T23:59:59", stations: [{ id: "NLE00102007", name: "WEESP, NL" }] }, { boundingPoints: [{ coordinates: [5.18, 52.1], type: "point" }], startDate: "1901-01-01T00:00:00", endDate: "2026-10-31T23:59:59", stations: [{ id: "NLM00006260", name: "DE BILT, NL" }] }] })],
  ["https://www.ncei.noaa.gov/access/services/data/v1", (u) => { if (u.searchParams.get("endDate") !== "2025-02-28") throw new Error(`period ${u.href}`); return [{ DATE: "2025-01", STATION: "NLM00006260", NAME: "DE BILT, NL", TAVG: "4.0", PRCP: "49.1" }, { DATE: "2025-02", STATION: "NLM00006260", NAME: "DE BILT, NL", TAVG: "4.5", PRCP: "64.7" }]; }],
  ["https://earthquake.usgs.gov/fdsnws/event/1/count", (u) => (u.searchParams.get("minmagnitude") === "0" ? "150000" : "1")],
  ["https://earthquake.usgs.gov/fdsnws/event/1/query", () => "time,latitude,longitude,depth,mag,place\n2025-01-07T01:05:16.000Z,28.6,87.4,10,7.1,\"Dingri, China\"\n"],
  ["https://api.fiscaldata.treasury.gov/services/dtg/metadata/", () => [{ title: "Debt to the Penny", short_description: "Total outstanding debt.", apis: [{ table_name: "Debt to the Penny", endpoint_txt: "/services/api/fiscal_service/v2/accounting/od/debt_to_penny", last_updated: "2026-12-21", earliest_date: "1993-04-01", latest_date: "2026-12-18", row_count: 8458, fields: [{ column_name: "record_date", pretty_name: "Record Date" }] }] }]],
  ["https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny", (u) => (u.searchParams.get("page[size]") === "1" ? { data: treasuryRows.slice(1), meta: { "total-count": 2 } } : { data: treasuryRows, meta: { "total-count": 2 } })],
  ["https://markets.newyorkfed.org/api/rates/secured/sofr/last/1.json", () => ({ refRates: sofr.slice(0, 1) })],
  ["https://markets.newyorkfed.org/api/rates/secured/sofr/search.json", () => ({ refRates: [...sofr] })],
  ["https://api.bls.gov/publicAPI/v2/timeseries/data/LNS14000000", (u) => ({ status: "REQUEST_SUCCEEDED", message: [], Results: { series: [{ seriesID: "LNS14000000", data: [{ year: u.searchParams.get("startyear"), period: "M01", value: "4.1" }] }] } })],
  ["https://api.us.socrata.com/api/catalog/v1", () => ({ results: [{ resource: { id: "9bhg-hcku", name: "Provisional COVID-19 Deaths by Sex and Age", data_updated_at: "2023-09-27" }, metadata: { license: "Public Domain U.S. Government" } }, { resource: { id: "nolc-0001", name: "Deaths, other" }, metadata: {} }] })],
  ["https://data.cdc.gov/api/views/9bhg-hcku.json", () => ({ name: "Provisional COVID-19 Deaths by Sex and Age", license: { name: "Public Domain U.S. Government" }, rowsUpdatedAt: 1695825811, attribution: "NCHS/DVS", columns: [{ fieldName: "state", name: "State", dataTypeName: "text" }, { fieldName: "sex", name: "Sex", dataTypeName: "text" }, { fieldName: "covid_19_deaths", name: "COVID-19 Deaths", dataTypeName: "number" }, { fieldName: "place", name: "Place", dataTypeName: "point" }] })],
  ["https://data.cdc.gov/api/views/nolc-0001.json", () => ({ name: "Deaths, other", columns: [] })],
  ["https://data.cdc.gov/resource/9bhg-hcku.json", (u) => { if (u.searchParams.get("$where") !== "`sex` in('Female')") throw new Error(`where ${u.href}`); return [{ sex: "Female", state: "Ohio", covid_19_deaths: "12" }, { sex: "Female", state: "Utah" }]; }],
  ["https://www.data.gov.qa/api/explore/v2.1/catalog/datasets/under-five-years-mortality-rate/exports/csv", () => "\uFEFFyear,gender,value\r\n2023,\"Total, both\",5.5\r\n2024,Total,5.1\r\n"],
  ["https://www.data.gov.qa/api/explore/v2.1/catalog/datasets", (u) => {
    const one = { dataset_id: "under-five-years-mortality-rate", metas: { default: { title: "Under-five mortality rate", license: "CC BY", publisher: "National Planning Council", data_processed: "2026-11-25T11:07:42+00:00", records_count: 2 } }, fields: [{ name: "year", label: "Year", type: "date" }, { name: "gender", label: "Gender", type: "text" }, { name: "value", label: "Value", type: "double" }] };
    const two = { dataset_id: "closed-set", metas: { default: { title: "Closed", license: "Restricted" } }, fields: [] };
    return u.pathname.endsWith("/datasets") ? { total_count: 2, results: [one, two] } : u.pathname.endsWith("closed-set") ? two : one;
  }],
  ["https://data.gov.il/api/3/action/", ckanOf([pack("p1", "תשלומים 2018", "cc-by", [{ id: IL_FILE, name: "תשלומים", last_modified: "2019-01-21T07:25:33", rows: [{ יעוד: "דיור", סכום: "100" }, { יעוד: "לימודים", סכום: "200" }] }])])],
  ["https://datos.gob.cl/api/3/action/", ckanOf([pack("p2", "Población", "cc-zero", [{ id: CL_FILE, name: "Por comuna", last_modified: "2025-07-21T21:18:22", rows: [{ comuna: "Arica", personas: "221364" }, { comuna: "Iquique", personas: "191468" }] }, { id: "00000000-0000-0000-0000-0000000000a2", name: "Archivo", datastore_active: false, rows: [{ a: "" }] }]), pack("p3", "Cerrado", "cc-nc", [{ id: CL_CLOSED, name: "x", rows: [{ a: "1" }] }])])],
  ["https://catalog.data.gov.tn/api/3/action/", ckanOf([pack("p4", "Barrages", "cc-by", [{ id: TN_FILE, name: "Barrages", last_modified: "2026-01-05T10:00:00", rows: [{ nom: "Sidi Salem", stock: "120.5" }] }])])],
];
export const handles = (url) => ROUTES.some(([at]) => String(url).startsWith(at));
export function answer(url, init) {
  const r = ROUTES.find(([at]) => String(url).startsWith(at));
  if (!r) throw new Error(`no recorded answer for ${url}`);
  return r[1](new URL(url), init);
}
