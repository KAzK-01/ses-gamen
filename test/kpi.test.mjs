import { test } from "node:test";
import assert from "node:assert/strict";
import { kpiLabel, kpiLeft, kpiPct, kpiCell, kpiWeekPct } from "../js/lib.js";

test("kpiLabel: 配信は人材・案件を分けて書く", () => {
  assert.equal(kpiLabel("配信人材"), "配信（人材）");
  assert.equal(kpiLabel("配信案件"), "配信（案件）");
  assert.equal(kpiLabel("提案"), "提案");
});

test("kpiLeft: 読めない・達成・あと何件", () => {
  assert.deepEqual(kpiLeft(null), { text: "—", kind: "" });
  assert.deepEqual(kpiLeft(0), { text: "達成", kind: "ok" });
  assert.deepEqual(kpiLeft(3), { text: "あと 3", kind: "warn" });
});

test("kpiPct: 目標0の週は満タン・超えても100・読めないと0", () => {
  assert.equal(kpiPct(0, 0), 100);
  assert.equal(kpiPct(17, 16), 100);
  assert.equal(kpiPct(4, 16), 25);
  assert.equal(kpiPct(null, 16), 0);
});

test("kpiWeekPct: 今週の棒は「あと」と同じ物差し（今週末までの累計目標に対する進み）", () => {
  assert.equal(kpiWeekPct(1, 1), 0);      // 今週の目標0でも、先週の遅れが残れば空
  assert.equal(kpiWeekPct(36, 12), 67);
  assert.equal(kpiWeekPct(36, 0), 100);
  assert.equal(kpiWeekPct(0, 0), 100);
  assert.equal(kpiWeekPct(8, null), 0);   // 読めなかった
});

test("kpiCell: 実績/目標、読めないときは —", () => {
  assert.equal(kpiCell(17, 16), "17/16");
  assert.equal(kpiCell(null, 6), "—/6");
});
