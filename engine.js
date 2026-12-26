(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.StatementCalendarEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const RECEIVED_STATUSES = new Set(["confirmed", "uploaded", "imported"]);
  const TERMINAL_STATUSES = new Set([...RECEIVED_STATUSES, "manual"]);
  // A long weekend moves a date by up to four days; cycles are at least 28 days apart, so 5 cannot reach a neighbour.
  const SAME_CYCLE_DAYS = 5;

  function parseDate(value) {
    if (!value) return null;
    if (value instanceof Date) return new Date(value.getTime());
    return new Date(`${value}T12:00:00`);
  }

  function iso(value) {
    const d = parseDate(value);
    if (!d || Number.isNaN(d.getTime())) return null;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function addDays(value, amount) {
    const d = parseDate(value);
    d.setDate(d.getDate() + amount);
    return d;
  }

  function addMonths(value, amount) {
    const d = parseDate(value);
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + amount);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d;
  }

  function safeDate(year, monthIndex, day) {
    const last = new Date(year, monthIndex + 1, 0).getDate();
    return new Date(year, monthIndex, Math.min(day, last), 12, 0, 0, 0);
  }

  // A period starts the day after a closing day: when the month is too short for it, that is the 1st of the next month.
  function startAfterClosing(year, monthIndex, day) {
    const last = new Date(year, monthIndex + 1, 0).getDate();
    return new Date(year, monthIndex, Math.min(day, last + 1), 12, 0, 0, 0);
  }

  function daysBetween(aValue, bValue) {
    const a = parseDate(aValue);
    const b = parseDate(bValue);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000); // a day with a clock change has 23 or 25 hours
  }

  function ruleLabel(account) {
    const rule = account.rule || { type: "manual" };
    if (rule.type === "calendarMonth") {
      return `Calendar month; expected around day ${rule.releaseDay || 2} of the following month`;
    }
    if (rule.type === "fixedRange") {
      return `Cycle day ${rule.startDay} to ${rule.endDay}; expected ${rule.releaseDay ? `around day ${rule.releaseDay}` : "the day after it closes"}`;
    }
    if (rule.type === "releaseDayOnly") {
      return `Expected around day ${rule.releaseDay || 27}; exact statement period must be confirmed`;
    }
    if (rule.type === "quarterly") {
      return `Quarterly; expected around day ${rule.releaseDay || 3} after each quarter end`;
    }
    return "Manual review; no reliable prediction rule";
  }

  function generatedEvent(account, periodStart, periodEnd, expectedReleaseDate) {
    const token = periodEnd ? iso(periodEnd) : iso(expectedReleaseDate);
    return {
      id: `pred-${account.id}-${token}`,
      accountId: account.id,
      periodStart,
      periodEnd,
      expectedReleaseDate,
      actualReleaseDate: null,
      calendarDate: expectedReleaseDate,
      status: "expected",
      source: `rule:${account.rule?.type || "manual"}`,
      notes: "",
      generated: true
    };
  }

  function generateAccountEvents(account, fromValue, toValue) {
    const rule = account.rule || { type: "manual" };
    const from = parseDate(fromValue);
    const to = parseDate(toValue);

    if (rule.type === "manual") {
      if (!account.manualReviewDate) return [];
      const reviewDate = parseDate(account.manualReviewDate);
      if (reviewDate < from || reviewDate > to) return [];
      return [{
        id: `manual-${account.id}-${iso(reviewDate)}`,
        accountId: account.id,
        periodStart: null,
        periodEnd: null,
        expectedReleaseDate: reviewDate,
        actualReleaseDate: null,
        calendarDate: reviewDate,
        status: "manual",
        source: "manual review date",
        notes: account.notes || "",
        generated: true
      }];
    }

    const events = [];
    const cursor = new Date(from.getFullYear(), from.getMonth() - 4, 1, 12);
    const endCursor = new Date(to.getFullYear(), to.getMonth() + 2, 1, 12);

    while (cursor <= endCursor) {
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      let event = null;

      if (rule.type === "calendarMonth") {
        event = generatedEvent(
          account,
          new Date(y, m, 1, 12),
          new Date(y, m + 1, 0, 12),
          safeDate(y, m + 1, rule.releaseDay || 2)
        );
      } else if (rule.type === "fixedRange") {
        const periodEnd = safeDate(y, m, rule.endDay);
        const startMonth = rule.startDay > rule.endDay ? m - 1 : m;
        const releaseDay = rule.releaseDay || rule.endDay + 1;
        const release = safeDate(y, releaseDay < rule.endDay ? m + 1 : m, releaseDay);
        event = generatedEvent(
          account,
          startAfterClosing(y, startMonth, rule.startDay),
          periodEnd,
          // In a short month both days can become the last one; a later release day is then the day after.
          releaseDay > rule.endDay && release <= periodEnd ? addDays(periodEnd, 1) : release
        );
      } else if (rule.type === "releaseDayOnly") {
        event = generatedEvent(account, null, null, safeDate(y, m, rule.releaseDay || 27));
      } else if (rule.type === "quarterly") {
        const quarterEndMonths = rule.quarterEndMonths || [3, 6, 9, 12];
        if (quarterEndMonths.includes(m + 1)) {
          event = generatedEvent(
            account,
            new Date(y, m - 2, 1, 12),
            new Date(y, m + 1, 0, 12),
            safeDate(y, m + (rule.releaseMonthOffset ?? 1), rule.releaseDay || 3)
          );
        }
      }

      if (event && event.expectedReleaseDate >= from && event.expectedReleaseDate <= to) events.push(event);
      cursor.setMonth(cursor.getMonth() + 1);
    }

    return events;
  }

  function resolvePredictedStatus(account, expectedValue, asOfValue) {
    const expected = parseDate(expectedValue);
    const asOf = parseDate(asOfValue);
    if (!expected || account.rule?.type === "manual" || account.cadence === "irregular") return "manual";
    return expected > asOf ? "expected" : "likely";
  }

  function sameDay(a, b) {
    return Boolean(a && b) && daysBetween(a, b) === 0;
  }

  // The one cycle a record stands for, or none: the nearest by its own period end, by release date where a period is missing.
  // The expected date names the cycle; the actual date of a very late release would point to the next one.
  function ownCycle(statement, account) {
    const periodEnd = parseDate(statement.periodEnd);
    const release = parseDate(statement.expectedReleaseDate || statement.actualReleaseDate);
    const anchor = periodEnd || release;
    if (!anchor) return { statement, cycle: null };
    const near = generateAccountEvents(account, addMonths(anchor, -2), addMonths(anchor, 6));
    let cycle = null;
    let daysOff = Infinity;
    for (const event of near) {
      const [predicted, recorded] = event.periodEnd && periodEnd ? [event.periodEnd, periodEnd] : [event.expectedReleaseDate, release];
      const days = recorded ? Math.abs(daysBetween(predicted, recorded)) : Infinity;
      // A manual review date is a reminder, not a predicted cycle, so only the same day counts.
      if (days <= (event.status === "manual" ? 0 : SAME_CYCLE_DAYS) && days < daysOff) [cycle, daysOff] = [event, days];
    }
    // Without predicted periods: a release day between the period end and this one means the record may be an older statement.
    if (cycle && !cycle.periodEnd && periodEnd && near.some(event =>
      event.expectedReleaseDate >= periodEnd && event.expectedReleaseDate < cycle.expectedReleaseDate
    )) cycle = null;
    return { statement, cycle, daysOff };
  }

  // Its status shows that a statement came, or a release date up to the as-of date that is not before the end of its period.
  function hasCome({ statement, cycle }, asOf) {
    if (RECEIVED_STATUSES.has(statement.status)) return true;
    const released = parseDate(statement.actualReleaseDate);
    const earliest = parseDate(statement.periodEnd || cycle?.periodEnd) ||
      (statement.expectedReleaseDate ? addDays(statement.expectedReleaseDate, -SAME_CYCLE_DAYS) : released);
    return Boolean(released && released <= asOf && released >= earliest);
  }

  // Two records of one cycle are surely the same statement only with the same period end or the same expected date.
  function sameStatement(awaited, received) {
    if (awaited.cycle?.id !== received.cycle?.id) return false;
    const periodEnd = awaited.statement.periodEnd || awaited.cycle?.periodEnd;
    const other = received.statement;
    if (sameDay(periodEnd, other.periodEnd)) return true;
    if (periodEnd && other.periodEnd && Math.abs(daysBetween(periodEnd, other.periodEnd)) > SAME_CYCLE_DAYS) return false;
    return sameDay(awaited.statement.expectedReleaseDate, other.expectedReleaseDate || (!other.periodEnd && other.actualReleaseDate));
  }

  function describe({ periodEnd, expectedReleaseDate, actualReleaseDate }) {
    return periodEnd ? `closing ${iso(periodEnd)}` : `released ${iso(expectedReleaseDate || actualReleaseDate)}`;
  }

  // Whether the statement of a record came, and what the dates leave open.
  function judge(record, received, account, replacesPrediction) {
    if (received.includes(record)) {
      let cycleNote = null;
      if ((account.rule?.type || "manual") === "manual") cycleNote = null;
      else if (!record.cycle) cycleNote = "Its dates fit no cycle of the rule, so it counts for no cycle.";
      else if (replacesPrediction && !sameStatement({ statement: record.cycle, cycle: record.cycle }, record)) {
        cycleNote = `Taken as the statement ${describe(record.cycle)}, though its dates differ. If it is an extra one, that statement is missing.`;
      }
      return { cycleCame: true, cycleNote };
    }
    const others = received.filter(other => other.statement.accountId === record.statement.accountId);
    if (others.some(other => sameStatement(record, other))) return { cycleCame: true, cycleNote: null };
    const maybe = others.find(other => record.cycle && other.cycle?.id === record.cycle.id);
    return {
      cycleCame: false,
      cycleNote: maybe ? `A statement ${describe(maybe.statement)} came and may be this one. If it is, set a status here.` : null
    };
  }

  function cycleDate(item) {
    return parseDate(item.periodEnd || item.expectedReleaseDate || item.actualReleaseDate);
  }

  function normalizeStatement(statement, account, asOfValue) {
    const periodStart = parseDate(statement.periodStart);
    const periodEnd = parseDate(statement.periodEnd);
    const expectedReleaseDate = parseDate(statement.expectedReleaseDate);
    const actualReleaseDate = parseDate(statement.actualReleaseDate);
    const calendarDate = actualReleaseDate || expectedReleaseDate;
    let status = statement.status || "expected";

    if (!TERMINAL_STATUSES.has(status)) {
      status = resolvePredictedStatus(account, expectedReleaseDate || calendarDate, asOfValue);
    }

    return {
      ...statement,
      periodStart,
      periodEnd,
      expectedReleaseDate,
      actualReleaseDate,
      calendarDate,
      status,
      generated: false
    };
  }

  function decorateEvent(event, account, asOfValue) {
    const asOf = parseDate(asOfValue);
    const expected = event.expectedReleaseDate;
    const toleranceDays = account.rule?.toleranceDays ?? 0;
    const dueDate = expected || event.calendarDate;
    const overdueDays = dueDate && dueDate <= asOf ? daysBetween(dueDate, asOf) : 0;
    const inferredStatus = event.status === "manual"
      ? "manual"
      : event.generated
        ? resolvePredictedStatus(account, expected, asOf)
        : event.status;

    // A record without proof that the statement came can be a gap like a prediction.
    const isGap = Boolean(
      !event.cycleCame &&
      inferredStatus === "likely" &&
      expected &&
      addDays(expected, toleranceDays) < asOf &&
      ["monthly", "quarterly"].includes(account.cadence)
    );

    return {
      ...event,
      status: inferredStatus,
      overdueDays,
      toleranceDays,
      isGap,
      manualOverdue: Boolean(inferredStatus === "manual" && dueDate && dueDate < asOf)
    };
  }

  function buildEvents(data, fromValue, toValue, asOfValue, overrides = {}) {
    const from = parseDate(fromValue);
    const to = parseDate(toValue);
    const asOf = parseDate(asOfValue);
    const accounts = new Map(data.accounts.map(account => [account.id, account]));
    const generated = data.accounts.flatMap(account => generateAccountEvents(account, from, to));
    const firstCycle = new Map();

    for (const statement of data.statements || []) {
      const cycle = cycleDate(statement);
      const first = firstCycle.get(statement.accountId);
      if (cycle && (!first || cycle < first)) firstCycle.set(statement.accountId, cycle);
    }

    // Cycles before the first recorded statement were never tracked, so they are not gaps.
    const tracked = generated.filter(event =>
      event.status === "manual" || !(cycleDate(event) < firstCycle.get(event.accountId))
    );

    const records = (data.statements || [])
      .filter(statement => accounts.has(statement.accountId))
      .map(statement => ownCycle(statement, accounts.get(statement.accountId)));
    const received = records.filter(({ statement, cycle }) => hasCome({ statement: { ...statement, ...overrides[statement.id] }, cycle }, asOf));
    const toEvent = (record, replacesPrediction) => {
      const account = accounts.get(record.statement.accountId);
      return { ...normalizeStatement(record.statement, account, asOf), ...judge(record, received, account, replacesPrediction) };
    };

    const usedActualIds = new Set();
    const merged = tracked.map(event => {
      const nearest = records.filter(record => record.cycle?.id === event.id)
        .reduce((best, record) => best && best.daysOff < record.daysOff ? best : record, null);
      if (!nearest) return event;
      usedActualIds.add(nearest.statement.id);
      return toEvent(nearest, true);
    });

    for (const record of records) {
      if (usedActualIds.has(record.statement.id)) continue;
      const event = toEvent(record, false);
      const anchor = event.calendarDate || event.expectedReleaseDate;
      if (anchor && anchor >= from && anchor <= to) merged.push(event);
    }

    return merged.map(event => {
      const account = accounts.get(event.accountId);
      let decorated = decorateEvent(event, account, asOf);
      const override = overrides[event.id];
      if (override?.status) {
        const due = decorated.expectedReleaseDate || decorated.calendarDate;
        decorated = {
          ...decorated,
          status: override.status,
          localOverride: true,
          isGap: false,
          cycleNote: decorated.cycleCame ? decorated.cycleNote : null,
          manualOverdue: Boolean(override.status === "manual" && due && due < asOf)
        };
      }
      return decorated;
    }).sort((a, b) => {
      const ad = a.calendarDate || a.expectedReleaseDate;
      const bd = b.calendarDate || b.expectedReleaseDate;
      return ad - bd;
    });
  }

  function summarize(events, asOfValue, soonDays = 30) {
    const asOf = parseDate(asOfValue);
    const soonLimit = addDays(asOf, soonDays);
    return {
      expectedSoon: events.filter(e => e.status === "expected" && e.expectedReleaseDate >= asOf && e.expectedReleaseDate <= soonLimit).length,
      likely: events.filter(e => e.status === "likely").length,
      confirmed: events.filter(e => e.status === "confirmed").length,
      waitingForUpload: events.filter(e => ["likely", "confirmed"].includes(e.status)).length,
      imported: events.filter(e => e.status === "imported").length,
      gaps: events.filter(e => e.isGap || e.manualOverdue).length
    };
  }

  function attentionEvents(events, asOfValue) {
    const asOf = parseDate(asOfValue);
    return events.filter(event => {
      const due = event.expectedReleaseDate || event.calendarDate;
      if (!due || due > asOf) return false;
      return event.status === "likely" || event.status === "confirmed" || event.manualOverdue;
    }).sort((a, b) => {
      const byAge = (b.overdueDays || 0) - (a.overdueDays || 0);
      if (byAge !== 0) return byAge;
      return (a.expectedReleaseDate || a.calendarDate) - (b.expectedReleaseDate || b.calendarDate);
    });
  }

  return {
    parseDate,
    iso,
    addDays,
    addMonths,
    safeDate,
    daysBetween,
    ruleLabel,
    generateAccountEvents,
    resolvePredictedStatus,
    buildEvents,
    summarize,
    attentionEvents
  };
});
