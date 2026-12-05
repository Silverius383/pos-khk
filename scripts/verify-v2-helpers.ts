import assert from "node:assert/strict";
import { buildSkuPrefix, defaultDueDate, isOverdueDebt } from "../lib/sku";
import { todayISO, wibDayStart, wibDayEnd, wibMonthStart } from "../utils/date";

assert.equal(buildSkuPrefix("Nugget"), "NUG");
assert.equal(buildSkuPrefix("Sosis & Bakso"), "SOS");
assert.equal(buildSkuPrefix("A"), "PRD");
assert.equal(buildSkuPrefix(""), "PRD");
assert.equal(buildSkuPrefix("   "), "PRD");

const base = new Date("2026-12-05T10:00:00.000Z");
const due = defaultDueDate(base);
assert.equal(due.toISOString().slice(0, 10), "2026-12-12");

// WIB boundary tests: 2026-12-05 01:00 WIB == 2026-12-04 18:00 UTC
const earlyMorningWib = new Date("2026-12-04T18:00:00.000Z");
assert.equal(todayISO(earlyMorningWib), "2026-12-05");
assert.equal(wibDayStart("2026-12-05").toISOString(), "2026-12-04T17:00:00.000Z");
assert.equal(wibDayEnd("2026-12-05").toISOString(), "2026-12-05T16:59:59.999Z");
assert.equal(wibMonthStart("2026-12").toISOString(), "2026-11-30T17:00:00.000Z");

const now = new Date("2026-12-10T12:00:00+07:00");
assert.equal(
  isOverdueDebt({ payment_status: "paid", due_date: "2026-12-01T00:00:00.000Z", created_at: "2026-11-20T00:00:00.000Z" }, now),
  false
);
assert.equal(
  isOverdueDebt({ payment_status: "pending", due_date: "2026-12-09T00:00:00+07:00", created_at: "2026-12-01T00:00:00+07:00" }, now),
  true
);
assert.equal(
  isOverdueDebt({ payment_status: "pending", due_date: "2026-12-10T15:00:00+07:00", created_at: "2026-12-01T00:00:00+07:00" }, now),
  false
);
assert.equal(
  isOverdueDebt({ payment_status: "pending", due_date: null, created_at: "2026-12-01T00:00:00+07:00" }, now),
  true
);
assert.equal(
  isOverdueDebt({ payment_status: "pending", due_date: null, created_at: "2026-12-05T00:00:00+07:00" }, now),
  false
);

console.log("verify-v2-helpers: all assertions passed");
