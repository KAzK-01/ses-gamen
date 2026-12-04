// 案件DB・人材DB 一覧の絞り込みのテスト。node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { skillOptions, startBucket, priceBucket, filterList, START_BUCKETS, PRICE_BUCKETS, listDate } from "../js/lib.js";

const T = "2026-12-04";
const A = [
  { 行: 1, メールID: "a1", 受信日: "2026-12-04", 会社: "テスト商事", 概要: "物流Java", スキル一覧: ["Java", "Spring"], 単価数値: 70, 開始月: "2027-01", 即日: false, 商流: "BP可", ステータス: "注力", 勤務地: "名古屋駅", 本文: "Java案件" },
  { 行: 2, メールID: "a2", 受信日: "2026-12-01", 会社: "見本システム", 概要: "基幹C#", スキル一覧: ["C#"], 単価数値: null, 開始月: "2026-12", 即日: true, 商流: "PPのみ", ステータス: "募集中", 勤務地: "刈谷", 本文: "" },
  { 行: 3, メールID: "a3", 受信日: "2026-11-05", 会社: "古い会社", 概要: "Java保守", スキル一覧: ["Java"], 単価数値: 55, 開始月: null, 即日: false, 商流: "BP可", ステータス: "募集終了", 勤務地: "豊田", 本文: "" },
  { 行: 4, メールID: null, 受信日: null, 会社: "手入力", 概要: "聞いたニーズ", スキル一覧: ["PHP"], 単価数値: 45, 開始月: "2027-03", 即日: false, 商流: "BP可", ステータス: "募集中", 勤務地: "", 本文: "" },
];

test("言語の札：多い順、同じ数なら名前順", () => {
  assert.deepEqual(skillOptions(A), [["Java", 2], ["C#", 1], ["PHP", 1], ["Spring", 1]]);
});

test("開始の分け方：即日と今月以前は『今月まで』、書いていなければ『未記載』", () => {
  assert.deepEqual(START_BUCKETS, ["今月まで", "来月", "再来月", "3か月以上先", "未記載"]);
  assert.equal(startBucket({ 開始月: "2026-12", 即日: true }, T), "今月まで");
  assert.equal(startBucket({ 開始月: "2026-11", 即日: false }, T), "今月まで");
  assert.equal(startBucket({ 開始月: "2027-01" }, T), "来月");          // 年をまたぐ
  assert.equal(startBucket({ 開始月: "2027-02" }, T), "再来月");
  assert.equal(startBucket({ 開始月: "2027-03" }, T), "3か月以上先");
  assert.equal(startBucket({ 開始月: null }, T), "未記載");
});

test("単価の分け方：上限込み、書いていなければ『スキル見合い・未記載』", () => {
  assert.deepEqual(PRICE_BUCKETS, ["〜50万", "51〜60万", "61〜70万", "71万〜", "スキル見合い・未記載"]);
  assert.equal(priceBucket(50), "〜50万");
  assert.equal(priceBucket(60), "51〜60万");
  assert.equal(priceBucket(70), "61〜70万");
  assert.equal(priceBucket(71), "71万〜");
  assert.equal(priceBucket(null), "スキル見合い・未記載");
});

const ids = (rows) => rows.map((r) => r.行);

test("絞り込みなし＝終了を除く全部（受信日のない手入力も残す）", () => {
  assert.deepEqual(ids(filterList(A, {}, T)), [1, 2, 4]);
  assert.deepEqual(ids(filterList(A, { status: "" }, T)), [1, 2, 3, 4]);   // 「すべて」
});

test("期間・言語・開始・商流・ステータス・単価・言葉で絞る", () => {
  assert.deepEqual(ids(filterList(A, { status: "", days: 7 }, T)), [1, 2, 4]);   // 11/05 は外れる。手入力は残す
  assert.deepEqual(ids(filterList(A, { status: "", skill: "Java" }, T)), [1, 3]);
  assert.deepEqual(ids(filterList(A, { start: "今月まで" }, T)), [2]);
  assert.deepEqual(ids(filterList(A, { flow: "PPのみ" }, T)), [2]);
  assert.deepEqual(ids(filterList(A, { flow: "BP可" }, T)), [1, 4]);
  assert.deepEqual(ids(filterList(A, { status: "注力" }, T)), [1]);
  assert.deepEqual(ids(filterList(A, { price: "スキル見合い・未記載" }, T)), [2]);
  assert.deepEqual(ids(filterList(A, { q: "かりや" }, T)), []);
  assert.deepEqual(ids(filterList(A, { q: "刈谷" }, T)), [2]);
  assert.deepEqual(ids(filterList(A, { q: "java" }, T)), [1]);                  // 大文字小文字を区別しない
});

test("人材は区分（自社PP／BP）で絞る", () => {
  const J = [{ 行: 1, 区分: "BP", ステータス: "営業中", スキル一覧: [] }, { 行: 2, 区分: "PP", ステータス: "営業停止", スキル一覧: [] },
    { 行: 3, 区分: "PP", ステータス: "注力人材", スキル一覧: [] }];
  assert.deepEqual(ids(filterList(J, { flow: "PP" }, T)), [3]);                  // 営業停止は既定で外す
  assert.deepEqual(ids(filterList(J, { flow: "PP", status: "" }, T)), [2, 3]);
});

test("一覧の受信日：時刻があれば日本時間で 12/04 11:17、なければ日付だけ", () => {
  assert.equal(listDate("2026-12-04T02:17:18+00:00", "2026-12-04"), "12/04 11:17");
  assert.equal(listDate(null, "2026-12-01"), "12/01");
  assert.equal(listDate(null, null), "");
});
