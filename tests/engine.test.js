const assert = require("assert");
const engine = require("../engine.js");

const account = {
  id: "demo",
  cadence: "monthly",
  confidence: "high",
  rule: { type: "calendarMonth", releaseDay: 2, toleranceDays: 3 }
};

const generated = engine.generateAccountEvents(
  account,
  "2026-09-01",
  "2026-11-30"
);

assert(generated.length >= 2, "calendar-month rule should generate future cycles");

const octoberRelease = generated.find(event =>
  engine.iso(event.expectedReleaseDate) === "2026-10-02"
);

assert(octoberRelease, "September period should predict an October 2 release");
assert.strictEqual(engine.iso(octoberRelease.periodStart), "2026-09-01");
assert.strictEqual(engine.iso(octoberRelease.periodEnd), "2026-09-30");

assert.strictEqual(
  engine.resolvePredictedStatus(account, "2026-11-10", "2026-11-07"),
  "expected"
);

assert.strictEqual(
  engine.resolvePredictedStatus(account, "2026-11-01", "2026-11-07"),
  "likely"
);

const data = {
  owners: [{ id: "alex", name: "Alex" }],
  accounts: [account],
  statements: []
};

const events = engine.buildEvents(
  data,
  "2026-09-01",
  "2026-11-30",
  "2026-10-10"
);

const overdue = events.find(event =>
  engine.iso(event.expectedReleaseDate) === "2026-10-02"
);

assert(overdue, "predicted event should exist");
assert.strictEqual(overdue.status, "likely");
assert.strictEqual(overdue.isGap, true, "event should be a gap after tolerance");

const quarterly = {
  id: "quarterly",
  cadence: "quarterly",
  confidence: "high",
  rule: {
    type: "quarterly",
    quarterEndMonths: [3, 6, 9, 12],
    releaseMonthOffset: 1,
    releaseDay: 3,
    toleranceDays: 5
  }
};

const qEvents = engine.generateAccountEvents(
  quarterly,
  "2026-08-01",
  "2026-11-30"
);

const q3 = qEvents.find(event => engine.iso(event.periodEnd) === "2026-09-30");
assert(q3, "Q3 statement should be generated");
assert.strictEqual(engine.iso(q3.expectedReleaseDate), "2026-10-03");

const actualData = {
  owners: [{ id: "alex", name: "Alex" }],
  accounts: [account],
  statements: [{
    id: "actual-september",
    accountId: "demo",
    periodStart: "2026-09-01",
    periodEnd: "2026-09-30",
    expectedReleaseDate: "2026-10-02",
    actualReleaseDate: "2026-10-03",
    status: "uploaded",
    source: "demo"
  }]
};

const merged = engine.buildEvents(
  actualData,
  "2026-09-01",
  "2026-11-30",
  "2026-10-10"
);

const actual = merged.find(event => event.id === "actual-september");
assert(actual, "actual statement should replace its prediction");
assert.strictEqual(actual.status, "uploaded");
assert.strictEqual(engine.iso(actual.actualReleaseDate), "2026-10-03");
assert.strictEqual(actual.isGap, false);

const fixedRange = {
  id: "fixed",
  cadence: "monthly",
  confidence: "high",
  rule: { type: "fixedRange", startDay: 9, endDay: 8, releaseDay: 9, toleranceDays: 2 }
};

const fixedEvents = engine.generateAccountEvents(
  fixedRange,
  "2026-08-01",
  "2026-10-31"
);

const septemberCycle = fixedEvents.find(event => engine.iso(event.periodEnd) === "2026-09-08");
assert(septemberCycle, "fixed-range cycle should be generated");
assert.strictEqual(engine.iso(septemberCycle.periodStart), "2026-08-09");
assert.strictEqual(engine.iso(septemberCycle.expectedReleaseDate), "2026-09-09");

const manualData = {
  owners: [{ id: "taylor", name: "Taylor" }],
  accounts: [{
    id: "manual",
    cadence: "irregular",
    confidence: "low",
    manualReviewDate: "2026-10-15",
    rule: { type: "manual" }
  }],
  statements: []
};

const manualEvents = engine.buildEvents(
  manualData,
  "2026-10-01",
  "2026-10-31",
  "2026-10-20"
);

assert.strictEqual(manualEvents.length, 1);
assert.strictEqual(manualEvents[0].status, "manual");
assert.strictEqual(manualEvents[0].manualOverdue, true);

const summary = engine.summarize(merged, "2026-10-10");
assert.deepStrictEqual(
  Object.keys(summary).sort(),
  ["confirmed", "expectedSoon", "gaps", "imported", "likely", "waitingForUpload"].sort()
);
assert.strictEqual(typeof summary.gaps, "number");

const sinceFirstRecord = engine.buildEvents(actualData, "2026-01-01", "2026-12-31", "2026-11-30");
assert.deepStrictEqual(
  sinceFirstRecord.map(event => [engine.iso(event.periodEnd), event.isGap]),
  [["2026-09-30", false], ["2026-10-31", true], ["2026-11-30", false]],
  "cycles before the first recorded statement are not predicted"
);

const releaseDayOnlyData = {
  accounts: [{
    id: "release-day",
    cadence: "monthly",
    rule: { type: "releaseDayOnly", releaseDay: 27, toleranceDays: 2 }
  }],
  statements: [{
    id: "recorded",
    accountId: "release-day",
    periodStart: "2026-08-21",
    periodEnd: "2026-09-20",
    expectedReleaseDate: "2026-09-27",
    status: "imported"
  }]
};
assert.deepStrictEqual(
  engine.buildEvents(releaseDayOnlyData, "2026-09-01", "2026-09-30", "2026-10-10").map(event => event.id),
  ["recorded"],
  "a recorded statement with a period replaces a release-day prediction"
);

process.env.TZ = "America/Toronto";
assert.strictEqual(engine.daysBetween("2026-03-01", "2026-03-31"), 30, "the spring clock change does not lose a day");

// A closing or release day moves with weekends and holidays: a record near a predicted cycle is that cycle.
const cycles = events => events.map(event => [engine.iso(event.periodEnd || event.expectedReleaseDate), event.status, event.isGap]);
const recordedCycles = (rule, statements, asOf = "2026-11-20") => cycles(engine.buildEvents(
  { accounts: [{ id: "moving", cadence: "monthly", rule }], statements: statements.map((statement, index) => ({ id: `r${index}`, accountId: "moving", status: "imported", ...statement })) },
  "2026-09-01", "2026-11-30", asOf
));
const closingDayRule = { type: "fixedRange", startDay: 9, endDay: 8, releaseDay: 9, toleranceDays: 0 };
assert.deepStrictEqual(
  recordedCycles(closingDayRule, [
    { periodEnd: "2026-09-08", expectedReleaseDate: "2026-09-09" },
    { periodEnd: "2026-10-09", expectedReleaseDate: "2026-10-10" }
  ]),
  [["2026-09-08", "imported", false], ["2026-10-09", "imported", false], ["2026-11-08", "likely", true]],
  "a closing day off by one replaces its own prediction and leaves the next cycle a gap"
);
assert.deepStrictEqual(
  recordedCycles({ type: "releaseDayOnly", releaseDay: 15, toleranceDays: 0 }, [
    { periodEnd: "2026-09-08", expectedReleaseDate: "2026-09-15" },
    { periodEnd: "2026-10-08", expectedReleaseDate: "2026-10-16" },
    { actualReleaseDate: "2026-11-13" }
  ]).map(row => row.slice(1)),
  [["imported", false], ["imported", false], ["imported", false]],
  "a release day off by one or two replaces its prediction"
);
assert.deepStrictEqual(
  recordedCycles({ type: "releaseDayOnly", releaseDay: 15, toleranceDays: 0 }, [
    { expectedReleaseDate: "2026-09-15", actualReleaseDate: "2026-10-13" }
  ], "2026-10-31"),
  [["2026-09-15", "imported", false], ["2026-10-15", "likely", true], ["2026-11-15", "expected", false]],
  "the expected date names the cycle, so a very late release does not hide the next gap"
);
const offBy = day => recordedCycles(closingDayRule, [
  { periodEnd: "2026-09-08", expectedReleaseDate: "2026-09-09" },
  { periodEnd: day, expectedReleaseDate: day }
], "2026-10-31").filter(row => row[2]).map(row => row[0]);
assert.deepStrictEqual(offBy("2026-10-03"), [], "five days early is still the same cycle");
assert.deepStrictEqual(offBy("2026-10-13"), [], "five days late is still the same cycle");
assert.deepStrictEqual(offBy("2026-10-02"), ["2026-10-08"], "six days early is not");
assert.deepStrictEqual(offBy("2026-10-14"), ["2026-10-08"], "six days late is not");
assert.deepStrictEqual(
  recordedCycles(closingDayRule, [
    { periodEnd: "2026-09-08", expectedReleaseDate: "2026-09-09" },
    { periodEnd: "2026-10-06", expectedReleaseDate: "2026-10-07", status: "uploaded" },
    { periodEnd: "2026-10-08", expectedReleaseDate: "2026-10-09" }
  ], "2026-10-31"),
  [["2026-09-08", "imported", false], ["2026-10-06", "uploaded", false], ["2026-10-08", "imported", false], ["2026-11-08", "expected", false]],
  "the nearest record takes the prediction and a second one stays visible"
);
const reviewed = engine.buildEvents({
  accounts: manualData.accounts,
  statements: [{ id: "near-review", accountId: "manual", expectedReleaseDate: "2026-10-13", status: "imported" }]
}, "2026-10-01", "2026-10-31", "2026-10-20");
assert.deepStrictEqual(reviewed.map(event => event.status), ["imported", "manual"], "a manual review date is no predicted cycle");

console.log("engine.test.js: all assertions passed");
