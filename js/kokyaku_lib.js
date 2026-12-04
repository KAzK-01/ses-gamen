// 顧客リストの計算（DOM を使わない）。node --test でテストする
// 家PCの台帳画面（morning/daicho_web.py）と同じ並び・CSV の形

export const RANKS = ["S", "A", "B", "C", "✕"];
export const STANCES = ["上位(案件出し)", "両方(案件メイン)", "両方(人材メイン)", "所属(人材だし)"];
export const NONE = "（未設定）";

// PostgREST の select に渡す列。文字・数字・_ 以外（「・」など）が入る列名は "" で囲む（囲まないと「failed to parse select」になる）
export function selectCols(names) { return names.map((n) => (/^[\p{L}\p{N}_]+$/u.test(n) ? n : `"${n}"`)).join(","); }
export const CO_COLS = selectCols(["会社キー", "会社名", "区分", "ランク", "スタンス", "タグ", "得意言語", "最終接触日", "取引状況", "商流",
  "得意な技術・業界", "単価感", "自社の担当営業", "住所", "備考"]);
const FREE = new Set(["gmail.com", "yahoo.co.jp", "outlook.jp", "outlook.com", "hotmail.com", "icloud.com",
  "docomo.ne.jp", "ezweb.ne.jp", "softbank.ne.jp", "i.softbank.jp", "au.com", "me.com"]);
const MAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

export function splitTags(s) {
  const out = [];
  for (const t of String(s || "").split(/[,、，]/).map((x) => x.trim())) if (t && !out.includes(t)) out.push(t);
  return out;
}

// [名前, 件数] を多い順（同じなら名前順）
export function countOpts(rows, pick) {
  const n = new Map();
  for (const r of rows) for (const x of pick(r)) n.set(x, (n.get(x) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"));
}

// f = {kubun, ranks[], stance, tag, lang, q}。kubun を渡さなければ顧客台帳だけ、"" ならすべて
export function filterCompanies(rows, peopleBy, f) {
  const kubun = f.kubun === undefined ? "顧客台帳" : f.kubun;
  const w = String(f.q || "").trim().toLowerCase();
  return rows.filter((r) => {
    if (kubun && r.区分 !== kubun) return false;
    if (f.ranks && f.ranks.length && !f.ranks.includes(r.ランク || NONE)) return false;
    if (f.stance && (r.スタンス || NONE) !== f.stance) return false;
    if (f.tag && !splitTags(r.タグ).includes(f.tag)) return false;
    if (f.lang && !(r.得意言語 || []).includes(f.lang)) return false;
    if (w) {
      const ps = peopleBy.get(r.会社キー) || [];
      const hay = [r.会社名, r.備考, r.住所, r.得意な技術・業界, (r.得意言語 || []).join(" "), ...ps.flatMap((p) => [p.氏名, p.メール])];
      if (!hay.some((v) => String(v || "").toLowerCase().includes(w))) return false;
    }
    return true;
  });
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const rankIdx = (r) => (RANKS.includes(r.ランク) ? RANKS.indexOf(r.ランク) : RANKS.length + (r.ランク ? 0 : 1));
const stanceIdx = (r) => (STANCES.includes(r.スタンス) ? STANCES.indexOf(r.スタンス) : STANCES.length + (r.スタンス ? 0 : 1));
const byLast = (a, b) => cmp(!a.最終接触日, !b.最終接触日) || cmp(b.最終接触日 || "", a.最終接触日 || "");
const byName = (a, b) => String(a.会社名 || "").localeCompare(String(b.会社名 || ""), "ja");

// rank＝ランク→スタンス→最終接触日が新しい順／last＝最終接触日が新しい順／name＝会社名順
export function sortCompanies(rows, sort) {
  const f = sort === "last" ? (a, b) => byLast(a, b) || byName(a, b)
    : sort === "name" ? byName
      : (a, b) => cmp(rankIdx(a), rankIdx(b)) || cmp(stanceIdx(a), stanceIdx(b)) || cmp(a.スタンス || "", b.スタンス || "") || byLast(a, b) || byName(a, b);
  return [...rows].sort(f);
}

// ---------- Shift_JIS（Windows の配信ソフト向け）。ブラウザの読み取り（shift_jis）から逆引き表を作る ----------
let SJIS = null;
function sjisMap() {
  if (SJIS) return SJIS;
  SJIS = new Map();
  const dec = new TextDecoder("shift_jis");
  for (let b = 0xa1; b <= 0xdf; b++) SJIS.set(dec.decode(new Uint8Array([b])), [b]);
  // 同じ字が2か所にあるときは小さい方の番号（Windows の cp932 と同じ。全 9,269 字を Python と突き合わせ済み）
  const leads = [];
  for (let l = 0x81; l <= 0x9f; l++) leads.push(l);
  for (let l = 0xe0; l <= 0xfc; l++) leads.push(l);
  for (const l of leads) {
    for (let t = 0x40; t <= 0xfc; t++) {
      if (t === 0x7f) continue;
      const ch = dec.decode(new Uint8Array([l, t]));
      if (ch.length === 1 && ch !== "�" && !SJIS.has(ch)) SJIS.set(ch, [l, t]);
    }
  }
  return SJIS;
}
export function sjisEncode(s) {
  const m = sjisMap(), out = [];
  for (const ch of String(s || "")) {
    const c = ch.codePointAt(0);
    if (c < 0x80) out.push(c);
    else out.push(...(m.get(ch) || [0x3f]));       // 出せない字は ?（家PCの台帳画面と同じ）
  }
  return new Uint8Array(out);
}
export function sjisCan(s) {
  const m = sjisMap();
  for (const ch of String(s || "")) if (ch.codePointAt(0) >= 0x80 && !m.has(ch)) return false;
  return true;
}

// Mail distributor の <%Name%>：「山田 太郎」→「山田様」、空・Shift_JIS で出せない名前は「ご担当者様」
export function distName(name, can = sjisCan) {
  let n = String(name || "").trim().replace(/\s*様\s*$/, "");
  n = n ? n.split(/[ 　]+/)[0] : "";
  if (n && !can(n)) n = "";
  return (n || "ご担当者") + "様";
}

export const DIST_COLS = ["e-mail", "Name", "ZipCode", "Prefecture", "Address", "Tel", "Birthday", "Occupation", "stand"];
// 今の絞り込み・並び順のまま。1行＝1メールアドレス、同じアドレスは上の会社の1回だけ
export function distRows(companies, peopleBy) {
  const rows = [DIST_COLS], seen = new Set();
  for (const c of companies) {
    for (const p of peopleBy.get(c.会社キー) || []) {
      for (const m of String(p.メール || "").match(MAIL_RE) || []) {
        if (seen.has(m.toLowerCase())) continue;
        seen.add(m.toLowerCase());
        rows.push([m, distName(p.氏名), "", "", "", "", "", c.会社名 || "", ""]);
      }
    }
  }
  return rows;
}

export const CSV_COLS = ["会社名", "ランク", "スタンス", "タグ", "最終接触日", "取引状況", "商流", "得意な技術・業界", "得意言語",
  "単価感", "自社の担当営業", "住所", "備考"];
export function companyCsvRows(companies, peopleBy) {
  return [[...CSV_COLS, "担当者（氏名 / 役職 / メール / 電話）"], ...companies.map((c) => [
    ...CSV_COLS.map((k) => (k === "得意言語" ? (c.得意言語 || []).join(", ") : c[k] ?? "")),
    (peopleBy.get(c.会社キー) || []).map((p) => [p.氏名, p.役職, p.メール, p.電話].map((x) => x || "").join(" / ")).join("\n")])];
}

// 区切り・引用符・改行を含むものだけ囲む。行末は CRLF（Excel・配信ソフト向け）
export function csvText(rows) {
  return rows.map((r) => r.map((v) => {
    const s = v == null ? "" : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\r\n") + "\r\n";
}

// 言語タグの候補：同じ名前 → 書き方の揺れ（js→JavaScript、組込→組込み）→ 前方一致 → 含む。選んだものと、くっついてくる親（Laravel→PHP）は出さない
export function tagSuggest(text, vocab, implies, picked) {
  const t = String(text || "").normalize("NFKC").trim().toLowerCase();
  if (!t) return [];
  const has = new Set(picked.map((x) => x.toLowerCase()));
  const out = [];
  const add = (n) => { if (!has.has(n.toLowerCase()) && !out.includes(n)) out.push(n); };
  const names = vocab.map((v) => v[0]);
  names.filter((n) => n.toLowerCase() === t).forEach(add);
  const hit = vocab.filter(([, p]) => new RegExp(p, "i").test(t)).map((v) => v[0]);
  const parents = new Set(hit.map((h) => implies[h]).filter(Boolean));
  hit.filter((h) => !parents.has(h)).forEach(add);
  names.filter((n) => n.toLowerCase().startsWith(t)).forEach(add);
  names.filter((n) => n.toLowerCase().includes(t)).forEach(add);
  return out.slice(0, 8);
}

// メールのドメインが会社の仲間（2人以上いるドメイン）と違う担当者のキー。違う会社の人が混ざっているかも、の目印
export function oddDomains(people) {
  const dom = (p) => { const m = String(p.メール || "").match(MAIL_RE); return m ? m[0].split("@")[1].toLowerCase() : ""; };
  const n = new Map();
  for (const p of people) { const d = dom(p); if (d && !FREE.has(d)) n.set(d, (n.get(d) || 0) + 1); }
  const top = [...n].sort((a, b) => b[1] - a[1]);
  if (!top.length || top[0][1] < 2 || (top[1] && top[1][1] === top[0][1])) return new Set();
  return new Set(people.filter((p) => { const d = dom(p); return d && !FREE.has(d) && d !== top[0][0]; }).map((p) => p.担当者キー));
}
