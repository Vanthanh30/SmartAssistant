import test from "node:test";
import assert from "node:assert/strict";
import { isOverdue, sessionAppearance } from "../src/features/studyCalendar/sessionAppearance.js";

const now = "2026-12-02T13:00:00Z";
const session = { status: "planned", start: "2026-12-02T12:00:00Z", end: now };

test("a session becomes overdue at its end, including sessions moved previously", () => {
  assert.equal(isOverdue(session, "2026-12-02T12:59:59Z"), false);
  assert.equal(isOverdue(session, now), true);
  assert.equal(sessionAppearance({ ...session, movedAt: "2026-12-01T00:00:00Z" }, now).state, "overdue");
  assert.equal(session.status, "planned");
});

test("reporting attendance stops overdue without pretending the Quiz is completed", () => {
  const attended = { ...session, attendance: { reportedAt: now } };
  assert.equal(isOverdue(attended, now), false);
  assert.equal(sessionAppearance(attended, now).state, "awaiting_quiz");
  assert.equal(sessionAppearance({ ...attended, status: "completed" }, now).state, "completed");
});

test("explicitly missed sessions differ from cancelled ones and never remain overdue", () => {
  const missed = { ...session, status: "cancelled", missedAt: now };
  assert.equal(isOverdue(missed, now), false);
  assert.equal(sessionAppearance(missed, now).label, "Đã bỏ lỡ");
  assert.equal(sessionAppearance({ ...session, status: "cancelled" }, now).state, "cancelled");
  assert.equal(isOverdue({ ...session, end: "invalid" }, now), false);
});
