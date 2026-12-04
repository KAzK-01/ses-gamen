// タスク一覧（返信・依頼／ルーティン／約束・フォロー／電話・SMS）の計算のテスト。node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TASK_STATES, stateLabel, sectionOf, sinceText, isoWeek, todayRoutines, routineCount, streak,
  inboxByKey, inboxKey, sortSection, todoCount, telLinks,
} from "../js/lib.js";

test("状態の表示名と値（ses.タスク の値はそのまま）", () => {
  assert.deepEqual(TASK_STATES.map(([v]) => v), ["未着手", "進行中", "待ち", "完了", "不要"]);
  assert.equal(stateLabel("未着手"), "未対応");
  assert.equal(stateLabel("進行中"), "対応中");
  assert.equal(stateLabel("完了"), "対応済み");
  assert.equal(stateLabel("不要"), "削除");
  assert.equal(stateLabel("待ち"), "待ち");
});

test("sectionOf：キーの頭で4つに分ける。昔の判断タスクは出さない", () => {
  assert.equal(sectionOf({ タスクキー: "返信:a" }), "reply");
  assert.equal(sectionOf({ タスクキー: "電話:a" }), "call");
  for (const k of ["フォロー:a", "次回:C社:2026-12-05", "会う:2026-49", "月末TEL:2026-12", "受付:2026-12-04"])
    assert.equal(sectionOf({ タスクキー: k }), "promise", k);
  assert.equal(sectionOf({ タスクキー: "判断:2026-12-04" }), null);
});

test("sinceText：届いてからの時間", () => {
  const now = new Date("2026-12-04T06:00:00Z");
  assert.equal(sinceText("2026-12-04T05:40:00Z", now).text, "20分");
  assert.equal(sinceText("2026-12-04T01:00:00+00:00", now).text, "5時間");
  assert.equal(sinceText("2026-12-04T01:00:00+00:00", now).late, false);
  assert.equal(sinceText("2026-12-02T01:00:00+00:00", now).text, "2日");
  assert.equal(sinceText("2026-12-02T01:00:00+00:00", now).late, true);         // 24時間を過ぎたら赤
  assert.equal(sinceText("2026-12-01", new Date(2026, 11, 4, 15)).text, "3日");    // 時刻の無い古い行は日数
  assert.equal(sinceText("", now).text, "");
});

test("isoWeek：家PCと同じ週の名前（YYYY-Www）", () => {
  assert.equal(isoWeek("2026-12-04"), "2026-W49");
  assert.equal(isoWeek("2027-01-01"), "2026-W53");
  assert.equal(isoWeek("2026-12-28"), "2026-W53");
  assert.equal(isoWeek("2026-01-01"), "2026-W01");
  assert.equal(isoWeek("2027-01-04"), "2027-W01");
});

const R = (期間, 項目, 状態, 区分 = "毎日") => ({ 期間, 項目, 状態, 区分, 名前: 項目 });
const ROUT = [
  R("2026-12-04", "電話", "未"), R("2026-12-04", "判断", "済"), R("2026-12-04", "提案", "未"),
  R("2026-12-04", "配信", "不要"), R("2026-12-04", "返信", "済"),
  R("2026-W49", "週目標", "未", "毎週"), R("2026-12", "月末TEL", "未", "月末"),
  R("2026-12-03", "判断", "済"), R("2026-12-03", "提案", "済"), R("2026-12-03", "配信", "済"), R("2026-12-03", "返信", "済"), R("2026-12-03", "電話", "済"),
  R("2026-12-02", "判断", "済"), R("2026-12-02", "提案", "不要"), R("2026-12-02", "配信", "済"), R("2026-12-02", "返信", "済"), R("2026-12-02", "電話", "済"),
  R("2026-12-01", "判断", "未"), R("2026-12-01", "提案", "済"),
  R("2026-W48", "週目標", "未", "毎週"),
];

test("todayRoutines：今日・今週・今月の分だけ、決まった順で", () => {
  assert.deepEqual(todayRoutines(ROUT, "2026-12-04").map((r) => r.項目), ["判断", "提案", "配信", "返信", "電話", "週目標", "月末TEL"]);
  assert.deepEqual(todayRoutines(ROUT, "2026-12-05").map((r) => r.項目), ["週目標", "月末TEL"]);   // 土曜：毎日の分はない
});

test("routineCount：削除したものは数えない", () => {
  assert.deepEqual(routineCount(todayRoutines(ROUT, "2026-12-04")), { done: 2, total: 6 });
});

test("streak：毎日の分が全部 ✓ の日が何日続いたか（今日は途中なら数えない）", () => {
  assert.equal(streak(ROUT, "2026-12-04"), 2);                     // 12/3・12/2（12/1 で切れる）
  const all = ROUT.map((r) => (r.期間 === "2026-12-04" ? { ...r, 状態: "済" } : r));
  assert.equal(streak(all, "2026-12-04"), 3);                      // 今日も全部 ✓ なら今日も数える
  assert.equal(streak([], "2026-12-04"), 0);
});

test("inboxByKey：同じキーの受付は新しいものだけ（反映待ち・要確認を出す）", () => {
  const rows = [
    { id: 9, 種類: "状態", 状態: "未", 中身: { キー: "返信:a", 状態: "完了" } },
    { id: 8, 種類: "下書き", 状態: "要確認", 結果: "下書きを作れませんでした", 中身: { キー: "返信:a" } },
    { id: 7, 種類: "ルーティン", 状態: "反映済", 中身: { 期間: "2026-12-04", 項目: "配信", 状態: "済" } },
    { id: 6, 種類: "メモ", 状態: "反映済", 中身: { 会社名: "A" } },
  ];
  const m = inboxByKey(rows);
  assert.equal(m.get("返信:a").id, 9);
  assert.equal(m.get(inboxKey({ 種類: "ルーティン", 中身: { 期間: "2026-12-04", 項目: "配信" } })).id, 7);
  assert.equal(m.size, 2);
});

test("sortSection：返信は新しい順、約束は期日順、待ちは最後", () => {
  const rs = [
    { タスクキー: "返信:old", 状態: "未着手", 詳細: { 届いた: "2026-11-20" } },
    { タスクキー: "返信:wait", 状態: "待ち", 詳細: { 届いた: "2026-12-04T05:00:00+00:00" } },
    { タスクキー: "返信:new", 状態: "未着手", 詳細: { 届いた: "2026-12-04T01:00:00+00:00" } },
  ];
  assert.deepEqual(sortSection(rs, "reply").map((r) => r.タスクキー), ["返信:new", "返信:old", "返信:wait"]);
  const ps = [
    { タスクキー: "会う:x", 状態: "未着手", 期日: "2026-12-04" }, { タスクキー: "次回:y", 状態: "未着手", 期日: "2026-12-02" },
    { タスクキー: "次回:z", 状態: "未着手", 期日: null }];
  assert.deepEqual(sortSection(ps, "promise").map((r) => r.タスクキー), ["次回:y", "会う:x", "次回:z"]);
  const cs = [{ タスクキー: "電話:a", 状態: "未着手", 詳細: { 送信: "2026-12-03T01:00:00Z" } },
    { タスクキー: "電話:b", 状態: "進行中", 詳細: { 送信: "2026-12-04T01:00:00Z" } }];
  assert.deepEqual(sortSection(cs, "call").map((r) => r.タスクキー), ["電話:b", "電話:a"]);
});

test("todoCount：今日やること＝返信・電話の未対応/対応中＋期日が今日までの約束", () => {
  const rs = [
    { タスクキー: "返信:a", 状態: "未着手" }, { タスクキー: "返信:b", 状態: "待ち" }, { タスクキー: "返信:c", 状態: "完了" },
    { タスクキー: "電話:d", 状態: "進行中" }, { タスクキー: "次回:e", 状態: "未着手", 期日: "2026-12-04" },
    { タスクキー: "次回:f", 状態: "未着手", 期日: "2026-12-09" }, { タスクキー: "判断:g", 状態: "未着手", 期日: "2026-12-04" },
  ];
  assert.equal(todoCount(rs, "2026-12-04"), 3);
});

test("telLinks：電話番号を押せる形に（数字と + だけ）", () => {
  assert.deepEqual(telLinks("090-1234-5678 / 052-000-0000"),
    [{ label: "090-1234-5678", href: "tel:09012345678" }, { label: "052-000-0000", href: "tel:0520000000" }]);
  assert.deepEqual(telLinks(""), []);
  assert.deepEqual(telLinks("javascript:alert(1)"), [{ label: "javascript:alert(1)", href: "tel:1" }]);
});
