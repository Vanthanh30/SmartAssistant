import test from "node:test";
import assert from "node:assert/strict";
import { lessonTopicText } from "../src/features/studyCalendar/lessonTopicText.js";

test("does not display legacy chunk surveys as topic summaries", () => {
  for (const banner of ["Đề mục trong đoạn", "Chủ đề trong đoạn"]) {
    assert.equal(lessonTopicText(`${banner}: A | B\nJ). Nguồn nóng T1 H = Q2`), "");
  }
});

test("removes PDF dividers and standalone promotional footers", () => {
  assert.equal(
    lessonTopicText("Nước chuyển thể.\r\nHọc online tại Mapstudy\r\n________________\r\n\r\nNhiệt độ không đổi."),
    "Nước chuyển thể.\n\nNhiệt độ không đổi.",
  );
});

test("preserves formulas, units, lists and topic explanations without mutation", () => {
  const content = "Công thức:\nn = N / N_A\nQ = m.c.Δt\nT = 10² K\n\n- Ý thứ nhất\n- Ý thứ hai";
  assert.equal(lessonTopicText(content), content);
  assert.equal(lessonTopicText(), "");
});
