import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRoute, pcStatus, PAGES } from "../js/lib.js";

test("parseRoute: ページとID", () => {
  assert.deepEqual(parseRoute("#/anken/M1"), { page: "anken", id: "M1" });
  assert.deepEqual(parseRoute("#/tasks"), { page: "tasks", id: null });
});

test("parseRoute: ログインのリンクの戻りはダッシュボード", () => {
  assert.deepEqual(parseRoute("#access_token=xx&type=magiclink"), { page: "dashboard", id: null });
  assert.deepEqual(parseRoute("#error=access_denied"), { page: "dashboard", id: null });
});

test("parseRoute: 空・知らないページ・旧タブ名", () => {
  assert.deepEqual(parseRoute(""), { page: "dashboard", id: null });
  assert.deepEqual(parseRoute("#/nanika"), { page: "dashboard", id: null });
  assert.deepEqual(parseRoute("#today"), { page: "matching", id: null });
  assert.deepEqual(parseRoute("#karte"), { page: "kokyaku", id: null });
  assert.deepEqual(parseRoute("#sagasu"), { page: "jinzai", id: null });
  assert.deepEqual(parseRoute("#kaku"), { page: "shuinyu", id: null });
});

test("parseRoute: IDの日本語・記号は元に戻す", () => {
  assert.deepEqual(parseRoute("#/kokyaku/" + encodeURIComponent("mail:株式会社A")), { page: "kokyaku", id: "mail:株式会社A" });
});

test("PAGES は7ページ", () => {
  assert.equal(PAGES.length, 7);
  assert.deepEqual(PAGES.map((p) => p[0]), ["dashboard", "tasks", "matching", "anken", "jinzai", "kokyaku", "shuinyu"]);
});

test("pcStatus: 90分以内は動いている", () => {
  const r = pcStatus("2026-12-04T09:00:00+09:00", new Date("2026-12-04T10:00:00+09:00"));
  assert.equal(r.ok, true);
  assert.equal(r.text, "最終更新 60分前");
});

test("pcStatus: 90分を超えたら止まっているかも", () => {
  const r = pcStatus("2026-12-04T08:00:00+09:00", new Date("2026-12-04T10:00:00+09:00"));
  assert.equal(r.ok, false);
  assert.match(r.text, /家PCが止まっているかも（最終 12\/4 08:00）/);
});

test("pcStatus: 写しが無い", () => {
  const r = pcStatus(null, new Date());
  assert.equal(r.ok, false);
  assert.equal(r.text, "まだ写しがありません");
});

import { filterTasks } from "../js/lib.js";
const ROWS = [
  { タスクキー: "a", 期日: "2026-12-03", 優先: 2, 状態: "未着手" },
  { タスクキー: "b", 期日: "2026-12-04", 優先: 1, 状態: "進行中" },
  { タスクキー: "c", 期日: "2026-12-09", 優先: 3, 状態: "未着手" },
  { タスクキー: "d", 期日: "2026-12-14", 優先: 1, 状態: "未着手" },
  { タスクキー: "e", 期日: null, 優先: 1, 状態: "未着手" },
  { タスクキー: "f", 期日: "2026-12-01", 優先: 1, 状態: "完了" },
  { タスクキー: "g", 期日: "2026-12-02", 優先: 1, 状態: "不要" },
];
const keys = (rs) => rs.map((r) => r.タスクキー);

test("filterTasks: 今日＝期日が今日以前の未完了", () => {
  assert.deepEqual(keys(filterTasks(ROWS, "today", "2026-12-04")), ["a", "b"]);
});
test("filterTasks: 今週＝7日以内の未完了", () => {
  assert.deepEqual(keys(filterTasks(ROWS, "week", "2026-12-04")), ["a", "b", "c"]);
});
test("filterTasks: 進行中だけ", () => {
  assert.deepEqual(keys(filterTasks(ROWS, "doing", "2026-12-04")), ["b"]);
});
test("filterTasks: すべて＝完了・不要以外、期日なしは最後", () => {
  assert.deepEqual(keys(filterTasks(ROWS, "all", "2026-12-04")), ["a", "b", "c", "d", "e"]);
});
test("filterTasks: 同じ期日は優先の小さい順", () => {
  const rs = [{ タスクキー: "x", 期日: "2026-12-04", 優先: 3, 状態: "未着手" }, { タスクキー: "y", 期日: "2026-12-04", 優先: 1, 状態: "未着手" }];
  assert.deepEqual(keys(filterTasks(rs, "today", "2026-12-04")), ["y", "x"]);
});

import { daysAgo } from "../js/ui.js";
import { todayStr as todayLocal } from "../js/lib.js";
test("daysAgo(0) はこの端末の今日（朝9時前でも前日にならない）", () => {
  assert.equal(daysAgo(0), todayLocal());
});

test("pcStatus: 夜は更新お休み（17:00の後に更新があれば正常）", () => {
  const r = pcStatus("2026-12-04T17:03:00+09:00", new Date("2026-12-04T23:00:00+09:00"));
  assert.equal(r.ok, true);
  assert.match(r.text, /夜は更新お休み（最終 12\/4 17:03）/);
});
test("pcStatus: 朝7時台の最初の更新中は前日17時の写しでも正常", () => {
  const r = pcStatus("2026-12-03T17:03:00+09:00", new Date("2026-12-04T07:10:00+09:00"));
  assert.equal(r.ok, true);
});
test("pcStatus: 7時40分になっても前日のままなら止まっているかも", () => {
  const r = pcStatus("2026-12-03T17:03:00+09:00", new Date("2026-12-04T07:40:00+09:00"));
  assert.equal(r.ok, false);
});
test("pcStatus: 夜でも夕方の更新が抜けていたら止まっているかも", () => {
  const r = pcStatus("2026-12-04T12:00:00+09:00", new Date("2026-12-04T23:00:00+09:00"));
  assert.equal(r.ok, false);
});
