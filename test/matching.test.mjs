// マッチング画面（今日の提案）の計算のテスト。node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { gmailLink, receivedText, aiPoints, matchOrder, skillSegments, matchSummary, detailHref, parseRoute, inboxByKey } from "../js/lib.js";

test("gmailLink：元のメールを Gmail で開く（案件の #2 は付けない）", () => {
  assert.equal(gmailLink("abc.123@mail.example#2"), "https://mail.google.com/mail/u/0/#search/rfc822msgid%3Aabc.123%40mail.example");
  assert.equal(gmailLink(""), "");
  assert.equal(gmailLink(null), "");
});

test("receivedText：仕入れた日時（日本時間）と、どれだけ前か", () => {
  const now = new Date("2026-12-04T05:30:00Z");
  assert.equal(receivedText("2026-12-04T02:17:18+00:00", "2026-12-04", now), "12/04 11:17（3時間前）");
  assert.equal(receivedText("2026-12-04T05:10:00+00:00", "2026-12-04", now), "12/04 14:10（20分前）");
  assert.equal(receivedText("2026-12-01T23:00:00+00:00", "2026-12-02", now), "12/02 08:00（2日前）");
  assert.equal(receivedText(null, "2026-12-01", new Date(2026, 11, 4, 15)), "12/01（3日前）");   // 時刻の無い古い行は日付だけ
  assert.equal(receivedText(null, "", now), "");
});

const J = { AIの印: "△", AIの理由: "単価ぎりぎり", AIのチェック: "上限を確認", AIの一致: "Java実務6年\n名古屋駅30分\n", AIの不一致: "AWSなし" };
const P = { 仕組みの理由: "★注力人材・新着案件(1日)・一致3", 一致スキル: "Java,Spring" };

test("aiPoints：評価・選んだ理由・一致した点・しない点", () => {
  assert.deepEqual(aiPoints(J, P), {
    mark: "△", reason: "単価ぎりぎり", why: ["★注力人材", "新着案件(1日)", "一致3"],
    good: ["Java実務6年", "名古屋駅30分"], bad: ["AWSなし", "確認：上限を確認"] });
  // 箇条書きの無い古い判定 → 一致スキルを一致した点に
  assert.deepEqual(aiPoints({ AIの印: "○", AIの理由: "OK" }, P).good, ["一致スキル：Java、Spring"]);
  // まだ Claude が読んでいない
  assert.deepEqual(aiPoints(null, {}), { mark: "", reason: "", why: [], good: [], bad: [] });
});

test("matchOrder：Claude の ○→△→未判定→×、同じ印は順番どおり", () => {
  const picks = [{ キー: "a", 順番: 1 }, { キー: "b", 順番: 2 }, { キー: "c", 順番: 3 }, { キー: "d", 順番: 4 }, { キー: "e", 順番: 5 }];
  const jm = { a: { AIの印: "×" }, b: { AIの印: "△" }, d: { AIの印: "○" }, e: { AIの印: "○" } };
  assert.deepEqual(matchOrder(picks, jm).map((p) => p.キー), ["d", "e", "b", "c", "a"]);
});

test("skillSegments：一致したスキルに印（JavaScript の中の Java には付けない）", () => {
  assert.deepEqual(skillSegments("Java, Spring Boot, AWS", "java,AWS"),
    [{ t: "Java", hit: true }, { t: ", Spring Boot, ", hit: false }, { t: "AWS", hit: true }]);
  assert.deepEqual(skillSegments("JavaScript / Java", "Java"), [{ t: "JavaScript / ", hit: false }, { t: "Java", hit: true }]);
  assert.deepEqual(skillSegments("PHP", ""), [{ t: "PHP", hit: false }]);
  assert.deepEqual(skillSegments("C言語, C#", "C#(.NET)"), [{ t: "C言語, C#", hit: false }]);   // 記号まじりで割れない語は無理に付けない
  assert.deepEqual(skillSegments("", "Java"), []);
});

test("matchSummary：Claude の印と判断の数", () => {
  const picks = [{ キー: "a", 判断: "送る" }, { キー: "b", 判断: "未" }, { キー: "c", 判断: "見送り" }, { キー: "d", 判断: "下書き済" }, { キー: "e" }];
  const jm = { a: { AIの印: "○" }, b: { AIの印: "○" }, c: { AIの印: "×" }, d: { AIの印: "△" } };
  assert.deepEqual(matchSummary(picks, jm), {
    marks: { "○": 2, "△": 1, "×": 1, 未判定: 1 }, judges: { 未: 2, 送る: 1, 下書き済: 1, 見送り: 1 } });
});

test("inboxByKey：マッチングは 判断 の受付だけ、キーごとに新しいもの", () => {
  const rows = [
    { id: 3, 種類: "判断", 状態: "未", 中身: { キー: "a|j", 判断: "送る" } },
    { id: 2, 種類: "判断", 状態: "反映済", 中身: { キー: "a|j", 判断: "未" } },
    { id: 1, 種類: "状態", 状態: "未", 中身: { キー: "返信:x", 状態: "完了" } }];
  const m = inboxByKey(rows, ["判断"]);
  assert.equal(m.get("a|j").id, 3);
  assert.equal(m.size, 1);
  assert.equal(inboxByKey(rows).size, 1);           // いつもの（タスク一覧）は 判断 を入れない
  assert.ok(inboxByKey(rows).has("返信:x"));
});

test("detailHref：詳細ページへのリンク（メールIDの @ や # も戻せる）", () => {
  const h = detailHref("jinzai", "a.b@x.example#2");
  assert.equal(h, "#/jinzai/a.b%40x.example%232");
  assert.deepEqual(parseRoute(h), { page: "jinzai", id: "a.b@x.example#2" });
  assert.equal(detailHref("anken", ""), "");
});
