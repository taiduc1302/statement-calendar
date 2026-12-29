window.statementCalendarData = {
  meta: {
    asOf: "2026-11-07",
    updatedAt: "2026-11-07",
    title: "Statement Calendar Demo",
    privacy: "Fictional demo metadata only. No real financial records."
  },

  owners: [
    { id: "alex", name: "Alex" },
    { id: "taylor", name: "Taylor" }
  ],

  accounts: [
    {
      id: "demo-chequing",
      owner: "alex",
      institution: "Demo Bank",
      name: "Everyday Chequing",
      suffix: "1234",
      cadence: "monthly",
      confidence: "high",
      rule: { type: "calendarMonth", releaseDay: 2, toleranceDays: 3 },
      notes: "Demo calendar-month account."
    },
    {
      id: "demo-rewards",
      owner: "alex",
      institution: "Demo Bank",
      name: "Rewards Credit Card",
      suffix: "5678",
      cadence: "monthly",
      confidence: "high",
      rule: { type: "fixedRange", startDay: 9, endDay: 8, releaseDay: 9, toleranceDays: 2 },
      notes: "Demo billing cycle that closes around the 8th."
    },
    {
      id: "demo-travel",
      owner: "taylor",
      institution: "Demo Credit Union",
      name: "Travel Credit Card",
      suffix: "2468",
      cadence: "monthly",
      confidence: "medium",
      rule: { type: "fixedRange", startDay: 21, endDay: 20, releaseDay: 21, toleranceDays: 3 },
      notes: "Demo statement cycle inferred from fictional history."
    },
    {
      id: "demo-brokerage",
      owner: "alex",
      institution: "Demo Brokerage",
      name: "Investment Account",
      suffix: "9012",
      cadence: "monthly",
      confidence: "high",
      rule: { type: "calendarMonth", releaseDay: 3, toleranceDays: 2 },
      notes: "Demo monthly brokerage statement."
    },
    {
      id: "demo-investment",
      owner: "taylor",
      institution: "Demo Credit Union",
      name: "Quarterly Investment Account",
      suffix: "3456",
      cadence: "quarterly",
      confidence: "high",
      rule: {
        type: "quarterly",
        quarterEndMonths: [3, 6, 9, 12],
        releaseMonthOffset: 1,
        releaseDay: 3,
        toleranceDays: 5
      },
      notes: "Demo quarterly statement."
    },
    {
      id: "demo-four-week",
      owner: "taylor",
      institution: "Demo Savings Co.",
      name: "Four-Week Credit Card",
      suffix: "4321",
      cadence: "every 28 days",
      confidence: "high",
      rule: { type: "everyDays", cycleDays: 28, closingDate: "2026-08-11", releaseAfterDays: 1, toleranceDays: 5 },
      notes: "Demo cycle of 28 days, 13 statements a year."
    },
    {
      id: "demo-irregular",
      owner: "taylor",
      institution: "Demo Savings Co.",
      name: "Irregular Savings Account",
      suffix: "7788",
      cadence: "irregular",
      confidence: "low",
      rule: { type: "manual" },
      manualReviewDate: "2026-10-15",
      notes: "Fictional account with insufficient history for reliable prediction."
    }
  ],

  statements: [
    {
      id: "demo-chequing-2026-08",
      accountId: "demo-chequing",
      periodStart: "2026-08-01",
      periodEnd: "2026-08-31",
      expectedReleaseDate: "2026-09-02",
      actualReleaseDate: "2026-09-02",
      status: "imported",
      source: "demo statement record",
      notes: "Processed in the demo history."
    },
    {
      id: "demo-chequing-2026-09",
      accountId: "demo-chequing",
      periodStart: "2026-09-01",
      periodEnd: "2026-09-30",
      expectedReleaseDate: "2026-10-02",
      actualReleaseDate: "2026-10-02",
      status: "uploaded",
      source: "demo statement record"
    },
    {
      id: "demo-rewards-2026-09",
      accountId: "demo-rewards",
      periodStart: "2026-08-09",
      periodEnd: "2026-09-08",
      expectedReleaseDate: "2026-09-09",
      actualReleaseDate: "2026-09-09",
      status: "imported",
      source: "demo statement record"
    },
    {
      id: "demo-rewards-2026-10",
      accountId: "demo-rewards",
      periodStart: "2026-09-09",
      periodEnd: "2026-10-08",
      expectedReleaseDate: "2026-10-09",
      actualReleaseDate: "2026-10-10",
      status: "confirmed",
      source: "demo institution email"
    },
    {
      id: "demo-travel-2026-09",
      accountId: "demo-travel",
      periodStart: "2026-08-21",
      periodEnd: "2026-09-20",
      expectedReleaseDate: "2026-09-21",
      actualReleaseDate: "2026-09-22",
      status: "imported",
      source: "demo statement record"
    },
    {
      id: "brokerage-2026-09",
      accountId: "demo-brokerage",
      periodStart: "2026-09-01",
      periodEnd: "2026-09-30",
      expectedReleaseDate: "2026-10-03",
      actualReleaseDate: "2026-10-03",
      status: "confirmed",
      source: "demo brokerage notification"
    },
    {
      id: "demo-investment-q3-2026",
      accountId: "demo-investment",
      periodStart: "2026-07-01",
      periodEnd: "2026-09-30",
      expectedReleaseDate: "2026-10-03",
      actualReleaseDate: "2026-10-04",
      status: "uploaded",
      source: "demo statement record"
    },
    {
      id: "demo-four-week-2026-08",
      accountId: "demo-four-week",
      periodStart: "2026-07-15",
      periodEnd: "2026-08-11",
      expectedReleaseDate: "2026-08-12",
      actualReleaseDate: "2026-08-12",
      status: "imported",
      source: "demo statement record"
    },
    {
      id: "demo-four-week-2026-10",
      accountId: "demo-four-week",
      periodStart: "2026-09-09",
      periodEnd: "2026-10-06",
      expectedReleaseDate: "2026-10-07",
      actualReleaseDate: "2026-10-07",
      status: "uploaded",
      source: "demo statement record"
    }
  ]
};
