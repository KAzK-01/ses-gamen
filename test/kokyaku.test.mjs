// 顧客リスト（会社一覧・CSV・言語タグ）の計算のテスト。node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitTags, countOpts, filterCompanies, sortCompanies, distName, distRows, companyCsvRows, csvText,
  sjisEncode, sjisCan, tagSuggest, oddDomains, NONE, selectCols, CO_COLS } from "../js/kokyaku_lib.js";
import { VOCAB, IMPLIES } from "../js/vocab.js";

const C = [
  { 会社キー: "a", 会社名: "テスト商事", 区分: "顧客台帳", ランク: "A", スタンス: "両方(案件メイン)", タグ: "既存, 名古屋", 得意言語: ["C#", "Java"], 最終接触日: "2026-11-30", 備考: "" },
  { 会社キー: "b", 会社名: "見本システム", 区分: "顧客台帳", ランク: "S", スタンス: "所属(人材だし)", タグ: "名古屋", 得意言語: ["PHP"], 最終接触日: null, 備考: "PHPに強い" },
  { 会社キー: "c", 会社名: "例示ソフト", 区分: "顧客台帳", ランク: "", スタンス: "", タグ: "", 得意言語: null, 最終接触日: "2026-12-01", 備考: "" },
  { 会社キー: "d", 会社名: "サンプル技研", 区分: "顧客台帳", ランク: "A", スタンス: "上位(案件出し)", タグ: "不明", 得意言語: ["Java"], 最終接触日: "2026-10-01", 備考: "" },
  { 会社キー: "mail:x", 会社名: "メール商事", 区分: "メール取引先", ランク: null, スタンス: null, タグ: null, 得意言語: null, 最終接触日: null, 備考: null },
];
const P = new Map([
  ["a", [{ 担当者キー: "yamada@test.example", 氏名: "山田 太郎", 役職: "部長", メール: "yamada@test.example", 電話: "052-000-0000" },
         { 担当者キー: "名:鈴木", 氏名: "鈴木", メール: "suzuki@test.example; s2@test.example" }]],
  ["b", [{ 担当者キー: "x", 氏名: "𠮷田", メール: "YAMADA@test.example" }, { 担当者キー: "y", 氏名: "", メール: "info@mihon.example" }]],
]);
const keys = (rows) => rows.map((r) => r.会社キー);

test("タグは「,」「、」で分け、重複を消す", () => {
  assert.deepEqual(splitTags("既存, 名古屋、既存"), ["既存", "名古屋"]);
  assert.deepEqual(splitTags(null), []);
});

test("選択肢：多い順（同じなら名前順）。タグの「不明」は出さない", () => {
  assert.deepEqual(countOpts(C, (r) => splitTags(r.タグ).filter((t) => t !== "不明")), [["名古屋", 2], ["既存", 1]]);
  assert.deepEqual(countOpts(C, (r) => r.得意言語 || []), [["Java", 2], ["C#", 1], ["PHP", 1]]);
});

test("絞り込み：既定は顧客台帳だけ。ランク（複数・未設定）・スタンス・タグ・言語・言葉（担当者名・メール・備考も）", () => {
  assert.deepEqual(keys(filterCompanies(C, P, {})), ["a", "b", "c", "d"]);
  assert.deepEqual(keys(filterCompanies(C, P, { kubun: "" })), ["a", "b", "c", "d", "mail:x"]);
  assert.deepEqual(keys(filterCompanies(C, P, { ranks: ["S", "A"] })), ["a", "b", "d"]);
  assert.deepEqual(keys(filterCompanies(C, P, { ranks: [NONE] })), ["c"]);
  assert.deepEqual(keys(filterCompanies(C, P, { stance: "所属(人材だし)" })), ["b"]);
  assert.deepEqual(keys(filterCompanies(C, P, { stance: NONE })), ["c"]);
  assert.deepEqual(keys(filterCompanies(C, P, { tag: "名古屋" })), ["a", "b"]);
  assert.deepEqual(keys(filterCompanies(C, P, { lang: "Java" })), ["a", "d"]);
  assert.deepEqual(keys(filterCompanies(C, P, { q: "鈴木" })), ["a"]);
  assert.deepEqual(keys(filterCompanies(C, P, { q: "mihon.example" })), ["b"]);
  assert.deepEqual(keys(filterCompanies(C, P, { q: "php" })), ["b"]);
});

test("並べ替え：ランク→スタンス→最終接触日が新しい順／最終接触日／会社名", () => {
  assert.deepEqual(keys(sortCompanies(C.slice(0, 4), "rank")), ["b", "d", "a", "c"]);
  assert.deepEqual(keys(sortCompanies(C.slice(0, 4), "last")), ["c", "a", "d", "b"]);
  assert.deepEqual(keys(sortCompanies(C.slice(0, 4), "name")), ["d", "b", "a", "c"].sort((x, y) =>
    C.find((r) => r.会社キー === x).会社名.localeCompare(C.find((r) => r.会社キー === y).会社名, "ja")));
});

test("Shift_JIS：漢字・半角カナ・丸数字は出せる、出せない字は ? にする", () => {
  assert.deepEqual([...sjisEncode("山田A")], [0x8e, 0x52, 0x93, 0x63, 0x41]);
  assert.deepEqual([...sjisEncode("ｱ①")], [0xb1, 0x87, 0x40]);
  assert.deepEqual([...sjisEncode("𠮷")], [0x3f]);
  assert.equal(sjisCan("山田"), true);
  assert.equal(sjisCan("𠮷田"), false);
});

test("ディストリビュータの Name：姓＋様、空や出せない字はご担当者様", () => {
  assert.equal(distName("山田 太郎"), "山田様");
  assert.equal(distName("山田太郎様"), "山田太郎様");
  assert.equal(distName(""), "ご担当者様");
  assert.equal(distName("𠮷田"), "ご担当者様");
});

test("ディストリビュータ用CSV：1行＝1アドレス、同じアドレスは上の会社の1回だけ", () => {
  const rows = distRows([C[0], C[1]], P);
  assert.deepEqual(rows[0], ["e-mail", "Name", "ZipCode", "Prefecture", "Address", "Tel", "Birthday", "Occupation", "stand"]);
  assert.deepEqual(rows.slice(1).map((r) => [r[0], r[1], r[7]]), [
    ["yamada@test.example", "山田様", "テスト商事"], ["suzuki@test.example", "鈴木様", "テスト商事"], ["s2@test.example", "鈴木様", "テスト商事"],
    ["info@mihon.example", "ご担当者様", "見本システム"]]);
});

test("一覧のCSV：会社の列＋担当者（1社1行、担当者は改行で並べる）", () => {
  const rows = companyCsvRows([C[0]], P);
  assert.equal(rows[0][0], "会社名");
  assert.equal(rows[0].at(-1), "担当者（氏名 / 役職 / メール / 電話）");
  assert.equal(rows[1][0], "テスト商事");
  assert.equal(rows[1][rows[0].indexOf("得意言語")], "C#, Java");
  assert.equal(rows[1].at(-1), "山田 太郎 / 部長 / yamada@test.example / 052-000-0000\n鈴木 /  / suzuki@test.example; s2@test.example / ");
});

test("CSV の文字：区切り・引用符・改行だけ囲む、行末は CRLF", () => {
  assert.equal(csvText([["a", "b,c"], ['x"y', "1\n2"], [null, 3]]), 'a,"b,c"\r\n"x""y","1\n2"\r\n,3\r\n');
});

test("言語タグの候補：前方一致→含む→書き方の揺れ（js・組込）。選んだものと親は出さない", () => {
  assert.deepEqual(tagSuggest("ja", VOCAB, IMPLIES, []).slice(0, 2), ["Java", "JavaScript"]);
  assert.deepEqual(tagSuggest("js", VOCAB, IMPLIES, [])[0], "JavaScript");
  assert.deepEqual(tagSuggest("組込", VOCAB, IMPLIES, [])[0], "組込み");
  assert.ok(!tagSuggest("ja", VOCAB, IMPLIES, ["Java"]).includes("Java"));
  assert.deepEqual(tagSuggest("laravel", VOCAB, IMPLIES, []), ["Laravel"]);
  assert.deepEqual(tagSuggest("", VOCAB, IMPLIES, []), []);
});

test("ドメインが仲間と違う担当者（違う会社の人かも）。フリーメールは見ない", () => {
  const ps = [{ 担当者キー: "1", メール: "a@x.example" }, { 担当者キー: "2", メール: "b@x.example" }, { 担当者キー: "3", メール: "c@y.example" },
    { 担当者キー: "4", メール: "d@gmail.com" }, { 担当者キー: "5", メール: "" }];
  assert.deepEqual([...oddDomains(ps)], ["3"]);
  assert.deepEqual([...oddDomains(ps.slice(1, 3))], []);              // 1人ずつなら決められない
});

test("読む列：「・」など文字以外が入った列名は \"\" で囲む（囲まないと PostgREST が読めない）", () => {
  assert.equal(selectCols(["会社キー", "得意な技術・業界", "単価感"]), '会社キー,"得意な技術・業界",単価感');
  for (const c of CO_COLS.split(",")) assert.ok(/^"[^"]+"$/.test(c) || /^[\p{L}\p{N}_]+$/u.test(c), c);
  assert.ok(CO_COLS.includes('"得意な技術・業界"'));
});
