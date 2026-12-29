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

// Closing days 28 to 31 in short months, a leap year included: no day is counted twice, no release falls on the closing day.
const monthEnd = endDay => ({ type: "fixedRange", startDay: endDay === 31 ? 1 : endDay + 1, endDay, toleranceDays: 0 });
for (const endDay of [28, 29, 30, 31]) {
  for (const year of [2027, 2028]) {
    const list = engine.generateAccountEvents({ id: "short", rule: monthEnd(endDay) }, `${year}-01-01`, `${year}-12-31`);
    list.forEach((event, index) => {
      const closed = engine.iso(event.periodEnd);
      assert.strictEqual(engine.daysBetween(closed, event.expectedReleaseDate), 1, `closing day ${endDay}: ${closed} is released the day after`);
      if (index) assert.strictEqual(engine.daysBetween(list[index - 1].periodEnd, event.periodStart), 1, `closing day ${endDay}: the period to ${closed} starts the day after the last one`);
    });
  }
}
assert.strictEqual(
  engine.ruleLabel({ rule: monthEnd(31) }),
  "Cycle day 1 to 31; expected the day after it closes",
  "there is no day 32"
);

// One missing statement stays a gap, and the only one, when all others came up to four days off a month-end rule.
for (const rule of [monthEnd(29), monthEnd(31), { type: "releaseDayOnly", releaseDay: 30 }, { type: "calendarMonth", releaseDay: 31 }]) {
  const due = engine.generateAccountEvents({ id: "end", rule }, "2027-11-01", "2028-04-30");
  for (const shift of [-4, 4]) {
    for (let missing = 1; missing < due.length; missing++) {
      const statements = due.map((event, index) => ({
        id: `s${index}`,
        accountId: "end",
        periodEnd: event.periodEnd && engine.iso(engine.addDays(event.periodEnd, shift)),
        expectedReleaseDate: engine.iso(engine.addDays(event.expectedReleaseDate, shift)),
        status: "imported"
      })).filter((_, index) => index !== missing);
      const gaps = engine.buildEvents({ accounts: [{ id: "end", cadence: "monthly", rule }], statements }, "2027-11-01", "2028-04-30", "2028-05-20")
        .filter(event => event.isGap).map(event => engine.iso(event.expectedReleaseDate));
      assert.deepStrictEqual(gaps, [engine.iso(due[missing].expectedReleaseDate)], `${rule.type}, shift ${shift}: only the missing statement is a gap`);
    }
  }
}

// A statement entered as still awaited is no proof that it came.
const awaited = (status, asOf) => recordedCycles({ type: "calendarMonth", releaseDay: 2, toleranceDays: 3 }, [
  { periodEnd: "2026-08-31", expectedReleaseDate: "2026-09-02" },
  { periodEnd: "2026-09-30", expectedReleaseDate: "2026-10-02", status }
], asOf)[1];
assert.deepStrictEqual(awaited("expected", "2026-10-31"), ["2026-09-30", "likely", true], "an awaited statement past its tolerance is a gap");
assert.deepStrictEqual(awaited(undefined, "2026-10-31"), ["2026-09-30", "likely", true], "so is one without a status");
assert.deepStrictEqual(awaited("expected", "2026-10-05"), ["2026-09-30", "likely", false], "not within the tolerance");
assert.deepStrictEqual(awaited("confirmed", "2026-10-31"), ["2026-09-30", "confirmed", false], "not when its release is confirmed");

// A release date up to the as-of date, or a second record of the same cycle that came, is proof.
const september = { periodEnd: "2026-09-30", expectedReleaseDate: "2026-10-02" };
const gapsOf = (statements, overrides, rule = { type: "calendarMonth", releaseDay: 2, toleranceDays: 3 }, cadence = "monthly") => engine.buildEvents({
  accounts: [{ id: "proof", cadence, rule }],
  statements: [{ id: "august", periodEnd: "2026-08-31", expectedReleaseDate: "2026-09-02", status: "imported" }, ...statements]
    .map((statement, index) => ({ id: `p${index}`, accountId: "proof", ...statement }))
}, "2026-09-01", "2026-10-31", "2026-10-31", overrides).filter(event => event.isGap).map(event => event.id);
for (const status of [undefined, "expected", "likely"]) {
  assert.deepStrictEqual(gapsOf([{ ...september, status, actualReleaseDate: "2026-10-02" }]), [], `released on its day, status ${status}: no gap`);
  assert.deepStrictEqual(gapsOf([{ ...september, status, actualReleaseDate: "2026-10-31" }]), [], `released on the as-of date, status ${status}: no gap`);
  assert.deepStrictEqual(gapsOf([{ ...september, status, actualReleaseDate: "2026-11-01" }]), ["p1"], `release still ahead, status ${status}: a gap`);
  assert.deepStrictEqual(gapsOf([{ ...september, status }]), ["p1"], `no sign that it came, status ${status}: a gap`);
}
assert.deepStrictEqual(
  gapsOf([{ ...september, expectedReleaseDate: "2026-10-03", actualReleaseDate: "2026-10-04" }], {}, { type: "quarterly", releaseDay: 3, toleranceDays: 5 }, "quarterly"),
  [],
  "a released quarter is no gap"
);
const placeholder = { ...september, id: "placeholder", status: "expected" };
const closedDayLater = { periodEnd: "2026-10-01", expectedReleaseDate: "2026-10-02" };
for (const came of [{ ...september, status: "imported" }, { ...closedDayLater, status: "imported" }, { ...september, actualReleaseDate: "2026-10-02" }]) {
  assert.deepStrictEqual(gapsOf([placeholder, came]), [], "a placeholder before the statement that came is no gap");
  assert.deepStrictEqual(gapsOf([came, placeholder]), [], "nor after it");
}
const twice = [placeholder, { ...september, id: "second", status: "expected" }];
assert.deepStrictEqual(gapsOf(twice, { second: { status: "imported" } }), [], "a local status is proof too");
assert.deepStrictEqual(gapsOf(twice).length > 0, true, "two placeholders prove nothing");
assert.deepStrictEqual(
  gapsOf([placeholder, { periodEnd: "2026-10-31", expectedReleaseDate: "2026-11-02", status: "imported" }]),
  ["placeholder"],
  "the statement of the next cycle proves nothing"
);

// A received record stands for one cycle at most, its own period first. In doubt the gap is shown, with a note.
const juneRule = { type: "calendarMonth", releaseDay: 6, toleranceDays: 4 };
const inJune = (statements, rule = juneRule) => engine.buildEvents({
  accounts: [{ id: "one", cadence: "monthly", rule }],
  statements: statements.map((statement, index) => ({ id: `o${index}`, accountId: "one", ...statement }))
}, "2027-05-01", "2027-06-20", "2027-06-20");
const juneGaps = (...args) => inJune(...args).filter(event => event.isGap).map(event => event.generated ? engine.iso(event.expectedReleaseDate) : event.id);
const april = { periodEnd: "2027-04-30", expectedReleaseDate: "2027-05-06", status: "uploaded" };
const aprilVeryLate = { periodEnd: "2027-04-30", actualReleaseDate: "2027-06-05", status: "imported" };
const aprilAgain = { periodEnd: "2027-04-30", expectedReleaseDate: "2027-06-04", status: "imported" };
const mayAwaited = { expectedReleaseDate: "2027-06-06", status: "expected" };
const releaseSix = { type: "releaseDayOnly", releaseDay: 6, toleranceDays: 4 };
assert.deepStrictEqual(juneGaps([aprilVeryLate, mayAwaited]), ["o1"], "a very late statement of April does not cover May");
assert.deepStrictEqual(juneGaps([mayAwaited, aprilVeryLate]), ["o0"], "in either order");
assert.deepStrictEqual(juneGaps([april, aprilAgain, mayAwaited]), ["o2"], "nor does a second copy of April");
assert.deepStrictEqual(juneGaps([aprilVeryLate]), ["2027-06-06"], "nor without an awaited record");
assert.deepStrictEqual(juneGaps([april, aprilAgain, mayAwaited], releaseSix), ["o2"], "nor with a release-day rule");
assert.deepStrictEqual(juneGaps([april, aprilAgain], releaseSix), ["2027-06-06"], "nor there without an awaited record");
assert.strictEqual(juneGaps([aprilVeryLate, mayAwaited], releaseSix).includes("o1"), true, "a very late release does not cover May there either");
assert.match(inJune([april, aprilAgain], releaseSix).find(event => event.id === "o1").cycleNote, /no cycle/, "the copy says that it counts for no cycle");
for (const may of [
  { periodEnd: "2027-05-31", actualReleaseDate: "2027-06-09", status: "imported" },
  { expectedReleaseDate: "2027-06-06", status: "imported" },
  { periodEnd: "2027-05-28", expectedReleaseDate: "2027-06-06", status: "confirmed" }
]) assert.deepStrictEqual(juneGaps([april, mayAwaited, may]), [], "the statement of May covers May");

const mayPlaceholder = { ...mayAwaited, periodEnd: "2027-05-31" };
const extra = { periodEnd: "2027-06-03", expectedReleaseDate: "2027-06-09", status: "imported" };
const doubtful = inJune([april, mayPlaceholder, extra]);
assert.deepStrictEqual(doubtful.filter(event => event.isGap).map(event => event.id), ["o1"], "a statement with other dates does not hide an awaited one");
assert.match(doubtful.find(event => event.id === "o1").cycleNote, /2027-06-03/, "the note names the statement that may be the same");
assert.deepStrictEqual(juneGaps([april, extra]), [], "without an awaited record it still replaces the prediction");
assert.match(inJune([april, extra]).find(event => event.id === "o1").cycleNote, /2027-05-31/, "and its note names the cycle it is taken for");
assert.deepStrictEqual(inJune([april, { ...mayPlaceholder, status: "imported" }]).map(event => event.cycleNote), [null, null], "statements on the rule carry no note");

assert.deepStrictEqual(inJune([april], { type: "manual" }).map(event => event.cycleNote), [null], "nor do records of an account without cycles");
assert.deepStrictEqual(engine.buildEvents({
  accounts: [{ id: "one", cadence: "monthly", rule: juneRule }],
  statements: [april, mayPlaceholder, extra].map((statement, index) => ({ id: `o${index}`, accountId: "one", ...statement }))
}, "2027-05-01", "2027-06-20", "2027-06-20", { o1: { status: "imported" } }).filter(event => event.isGap || event.id === "o1").map(event => [event.id, event.isGap, event.cycleNote]), [["o1", false, null]], "a local status settles the doubt");

for (const periodEnd of ["2027-05-31", undefined]) {
  const released = actualReleaseDate => juneGaps([april, { ...mayAwaited, periodEnd, actualReleaseDate }]);
  assert.deepStrictEqual(released("2027-05-06"), ["o1"], `released before its period ended, period end ${periodEnd}: no proof`);
  assert.deepStrictEqual(released("2027-05-30"), ["o1"], `nor on the day before the end, period end ${periodEnd}`);
  assert.deepStrictEqual(released("2027-05-31"), [], `released on the closing day, period end ${periodEnd}: proof`);
}
assert.deepStrictEqual(juneGaps([april, { ...mayAwaited, actualReleaseDate: "2027-05-06" }], releaseSix), ["o1"], "released a month early under a release-day rule: no proof");
assert.deepStrictEqual(juneGaps([april, { ...mayAwaited, actualReleaseDate: "2027-06-03" }], releaseSix), [], "released three days early: proof");

// A release day that is missing in a short month is the last day, as with the other rules, but never the closing day.
const februaryRelease = (endDay, releaseDay, year = 2027) => engine.iso(engine.generateAccountEvents(
  { id: "release", rule: { type: "fixedRange", startDay: endDay + 1, endDay, releaseDay } }, `${year}-01-01`, `${year}-04-30`
).find(event => engine.iso(event.periodEnd).startsWith(`${year}-02`)).expectedReleaseDate);
assert.strictEqual(februaryRelease(8, 31), "2027-02-28", "released on the 31st, closed on the 8th");
assert.strictEqual(februaryRelease(25, 30), "2027-02-28", "released on the 30th, closed on the 25th");
assert.strictEqual(februaryRelease(8, 31, 2028), "2028-02-29", "the same in a leap year");
assert.strictEqual(februaryRelease(28, 29), "2027-03-01", "closed on the last day: released the day after");
assert.strictEqual(februaryRelease(28, 30), "2027-03-01", "so too with a later release day");
assert.strictEqual(februaryRelease(28, 5), "2027-03-05", "a release in the next month is not touched");

// A 28-day cycle, 13 statements a year. Each one left out is the only gap, by its own rule and under every rule by the month.
const fourWeeks = Array.from({ length: 14 }, (_, index) => {
  const closing = engine.iso(engine.addDays("2026-01-08", 28 * index));
  return { periodEnd: closing, expectedReleaseDate: engine.iso(engine.addDays(closing, 1)), status: "imported" };
});
const everyFourWeeks = { type: "everyDays", cycleDays: 28, closingDate: "2026-06-25", toleranceDays: 2 };
const fourWeekEvents = (statements, rule, cadence = "monthly", window = ["2026-01-01", "2027-01-31", "2027-01-31"]) => engine.buildEvents({
  accounts: [{ id: "weeks", cadence, rule }],
  statements: statements.map((statement, index) => ({ id: `w${index}`, accountId: "weeks", ...statement }))
}, ...window);
const fourWeekGaps = (...args) => fourWeekEvents(...args).filter(event => event.isGap).map(event => engine.iso(event.expectedReleaseDate));
const releaseOnly = fourWeeks.map(({ expectedReleaseDate, status }) => ({ expectedReleaseDate, status }));
// With the expected date copied from a rule by the month, thirteen of fourteen statements fill thirteen months.
const byRuleDate = fourWeeks.map(({ expectedReleaseDate, status }) => ({ expectedReleaseDate: `${expectedReleaseDate.slice(0, 8)}09`, actualReleaseDate: expectedReleaseDate, status }));
for (const rule of [everyFourWeeks, { ...closingDayRule, toleranceDays: 2 }, { type: "calendarMonth", releaseDay: 2, toleranceDays: 3 }, { type: "releaseDayOnly", releaseDay: 15, toleranceDays: 2 }]) {
  for (const list of [fourWeeks, releaseOnly, ...(rule === everyFourWeeks ? [] : [byRuleDate])]) {
    assert.deepStrictEqual(fourWeekGaps(list, rule), [], `${rule.type}: 28-day statements that all came give no gap`);
    for (let missing = 1; missing < list.length - 1; missing++) {
      const kept = list.filter((_, index) => index !== missing);
      assert.deepStrictEqual(fourWeekGaps(kept, rule), [fourWeeks[missing].expectedReleaseDate], `${rule.type}: 28-day statement ${missing} is the only gap`);
    }
  }
}
const [firstWeeks] = engine.generateAccountEvents({ id: "weeks", rule: everyFourWeeks }, "2026-02-01", "2026-03-01");
assert.deepStrictEqual([firstWeeks.periodStart, firstWeeks.periodEnd, firstWeeks.expectedReleaseDate].map(engine.iso), ["2026-01-09", "2026-02-05", "2026-02-06"], "dates before the known closing are counted back");
assert.deepStrictEqual(fourWeekGaps(fourWeeks.filter((_, index) => index !== 5), everyFourWeeks, "every 28 days"), ["2026-05-29"], "the name of the cadence does not hide a gap");
for (const broken of [{ cycleDays: undefined }, { cycleDays: 0 }, { cycleDays: 7 }, { closingDate: undefined }, { closingDate: "soon" }]) {
  assert.throws(() => fourWeekGaps(fourWeeks, { ...everyFourWeeks, ...broken }), /Account weeks: the rule everyDays needs/, "an incomplete rule does not hide the gaps of its account");
}

// The cycle in use is named, and a statement that is only awaited does not count towards it.
const monthRule = { type: "calendarMonth", releaseDay: 2, toleranceDays: 3 };
const inUse = (statements, rule, overrides) => engine.accountInUse({ id: "weeks", cadence: "monthly", rule }, statements.map((statement, index) => ({ id: `w${index}`, accountId: "weeks", ...statement })), overrides).rule;
assert.match(engine.ruleLabel({ rule: inUse(fourWeeks, monthRule) }), /Every 28 days, measured from the recorded statements/);
assert.match(fourWeekEvents(fourWeeks.filter((_, index) => index !== 5), monthRule).find(event => event.isGap).cycleNote, /every 28 days/);
assert.strictEqual(inUse(fourWeeks.slice(0, 3), monthRule), monthRule, "three statements are too few");
const lastAwaited = fourWeeks.slice(0, 4).map((statement, index) => index === 3 ? { ...statement, status: "expected" } : statement);
assert.strictEqual(inUse(lastAwaited, monthRule), monthRule, "an awaited one proves nothing");
assert.strictEqual(inUse(lastAwaited, monthRule, { w3: { status: "imported" } }).cycleDays, 28, "a local status does");
assert.strictEqual(inUse(fourWeeks, { type: "manual" }).type, "manual", "manual review stays manual");

// Every second statement of a 14-day bank lies on a 28-day cycle, and every one of a 42-, 56- or 84-day bank does or every second.
const everyDaysFrom = (first, days, count) => Array.from({ length: count }, (_, index) => {
  const closing = engine.iso(engine.addDays(first, days * index));
  return { periodEnd: closing, expectedReleaseDate: engine.iso(engine.addDays(closing, 1)), status: "imported" };
});
const eighth = { ...closingDayRule, toleranceDays: 2 };
for (const days of [14, 21, 35, 42, 56, 84]) {
  const list = everyDaysFrom("2026-01-08", days, 14);
  for (let missing = 0; missing < list.length; missing++) {
    assert.strictEqual(inUse(list.filter((_, index) => index !== missing), eighth), eighth, `a bank of ${days} days is not one of 28 days`);
  }
}
const twoWeeks = everyDaysFrom("2026-01-08", 14, 14).filter(({ periodEnd }) => periodEnd !== "2026-04-16");
assert.deepStrictEqual(fourWeekGaps(twoWeeks, eighth, "monthly", ["2026-01-01", "2026-07-17", "2026-07-17"]), ["2026-04-09", "2026-05-09"], "a missing 14-day statement is not hidden");

// A monthly bank that is late by varying days, entered as the README says: the rule date as expected, the real one as actual.
const twelfth = { type: "releaseDayOnly", releaseDay: 12, toleranceDays: 3 };
const lateGaps = (days, asOf) => fourWeekGaps(days.map((late, index) => {
  const expectedReleaseDate = `2025-0${index + 1}-12`;
  return { expectedReleaseDate, actualReleaseDate: engine.iso(engine.addDays(expectedReleaseDate, late ?? 0)), status: "imported", late };
}).filter(statement => statement.late !== null), twelfth, "monthly", ["2025-01-01", asOf, asOf]);
assert.deepStrictEqual(lateGaps([5, 9, 8, 4, 4], "2025-06-01"), [], "late releases that look like 28 days give no false gap");
assert.deepStrictEqual(lateGaps([5, 9, 8, 4, -1], "2025-06-01"), [], "nor with one a day early");
assert.deepStrictEqual(lateGaps([4, 10, null, 8, 4, 1, 9], "2025-07-30"), ["2025-03-12"], "and the missing one keeps its date");

// A bank that left the 28 days for its present monthly rule gives no false gaps after the change.
const nowMonthly = [...everyDaysFrom("2026-01-08", 28, 12), ...[1, 2, 3, 4, 5].map(month => ({ periodEnd: `2027-0${month}-08`, expectedReleaseDate: `2027-0${month}-09`, status: "imported" }))];
assert.strictEqual(inUse(nowMonthly, eighth), eighth, "the latest statements decide");
assert.deepStrictEqual(fourWeekGaps(nowMonthly, eighth, "monthly", ["2027-01-01", "2027-05-20", "2027-05-20"]), [], "the monthly statements after the change give no gap");

// Monthly statements never look like that, whatever day the rule names, with one of them missing or not.
for (const endDay of [1, 8, 15, 28, 30, 31]) {
  const months = engine.generateAccountEvents({ id: "weeks", rule: monthEnd(endDay) }, "2027-01-01", "2028-06-30")
    .map(event => ({ periodEnd: engine.iso(event.periodEnd), expectedReleaseDate: engine.iso(event.expectedReleaseDate), status: "imported" }));
  for (const releaseDay of [2, 16, 29]) {
    const rule = { type: "releaseDayOnly", releaseDay };
    for (let start = 0; start < months.length - 4; start++) for (let missing = start; missing < start + 5; missing++) {
      assert.strictEqual(inUse(months.slice(start, start + 5).filter((_, index) => start + index !== missing), rule), rule, `closing day ${endDay} stays monthly`);
    }
    assert.strictEqual(inUse(months, rule), rule, `closing day ${endDay} stays monthly over a long history`);
  }
}

console.log("engine.test.js: all assertions passed");
