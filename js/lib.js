// 画面の計算だけ（DOM を使わない）。node --test でテストする

export const PAGES = [
  ["dashboard", "ダッシュボード"],
  ["tasks", "タスク一覧"],
  ["matching", "マッチング"],
  ["anken", "案件DB"],
  ["jinzai", "人材DB"],
  ["kokyaku", "顧客リスト"],
  ["shuinyu", "手入力"],
];
const KNOWN = new Set(PAGES.map((p) => p[0]));
const OLD = { today: "matching", karte: "kokyaku", sagasu: "jinzai", kaku: "shuinyu" }; // 前の画面のタブ名

// "#/anken/ID" → {page, id}。ログインのリンクの戻り（#access_token=…）や知らないものはダッシュボード
export function parseRoute(hash) {
  const h = String(hash || "").replace(/^#/, "");
  if (!h || /^(access_token|error|refresh_token)=/.test(h) || h.includes("=")) return { page: "dashboard", id: null };
  if (OLD[h]) return { page: OLD[h], id: null };
  const [, page, ...rest] = h.split("/");
  if (!h.startsWith("/") || !KNOWN.has(page)) return { page: "dashboard", id: null };
  const raw = rest.join("/");
  let id = null;
  if (raw) {
    try { id = decodeURIComponent(raw); } catch { id = raw; }
  }
  return { page, id };
}

const pad = (n) => String(n).padStart(2, "0");

// 家PCの30分ごとの更新は毎日 7:00〜17:00（Windowsタスク「SES朝コックピット」）
const RUN_FIRST = 7 * 60, RUN_LAST = 17 * 60, STEP = 30;
const at = (d, min) => { const x = new Date(d); x.setHours(0, min, 0, 0); return x; };
// now の時点で、すでに始まっているはずの最後の更新の時刻
function lastSlot(now) {
  const m = now.getHours() * 60 + now.getMinutes();
  if (m < RUN_FIRST) { const y = new Date(now); y.setDate(y.getDate() - 1); return at(y, RUN_LAST); }
  return at(now, Math.min(RUN_LAST, Math.floor(m / STEP) * STEP));
}
function prevSlot(slot) {
  const m = slot.getHours() * 60 + slot.getMinutes();
  if (m <= RUN_FIRST) { const y = new Date(slot); y.setDate(y.getDate() - 1); return at(y, RUN_LAST); }
  return new Date(slot - STEP * 60000);
}

// 家PCが最後に Supabase へ写した時刻から、動いているかを判断する。
// 1つ前の更新（から30分の余裕）より古ければ「止まっているかも」。夜・朝一番の更新中は「お休み」
export function pcStatus(lastIso, now) {
  if (!lastIso) return { ok: false, text: "まだ写しがありません" };
  const t = new Date(lastIso);
  const stamp = `${t.getMonth() + 1}/${t.getDate()} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
  const ok = t >= new Date(prevSlot(lastSlot(now)) - 30 * 60000);
  if (!ok) return { ok: false, text: `家PCが止まっているかも（最終 ${stamp}）` };
  const m = now.getHours() * 60 + now.getMinutes();
  if (m < RUN_FIRST || m >= RUN_LAST + STEP || t < at(now, RUN_FIRST)) return { ok: true, text: `夜は更新お休み（最終 ${stamp}）` };
  return { ok: true, text: `最終更新 ${Math.max(Math.floor((now - t) / 60000), 0)}分前` };
}

// "3分前" "2時間前" "12/3"
export function ago(iso, now) {
  if (!iso) return "";
  const t = new Date(iso);
  const min = Math.floor((now - t) / 60000);
  if (min < 60) return `${Math.max(min, 0)}分前`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}時間前`;
  return `${t.getMonth() + 1}/${t.getDate()}`;
}

// "YYYY-MM-DD" に n 日足す（タイムゾーンに左右されないよう UTC で計算）
export function addDays(ymd, n) {
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// 今の日付 "YYYY-MM-DD"（この端末の時刻で）
export function todayStr(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// ---------- 毎月のKPI（家PCの goals.kpi_block が作った数字を出すだけ） ----------
const KPI_NAMES = { 配信人材: "配信（人材）", 配信案件: "配信（案件）" };
export const kpiLabel = (k) => KPI_NAMES[k] || k;
// 今週あと何件か（null＝台帳が読めなかった）
export function kpiLeft(n) {
  if (n == null) return { text: "—", kind: "" };
  return n <= 0 ? { text: "達成", kind: "ok" } : { text: `あと ${n}`, kind: "warn" };
}
// 棒の長さ（%）。目標0の週は満タン
export function kpiPct(done, goal) {
  if (done == null) return 0;
  if (!(goal > 0)) return 100;
  return Math.min(100, Math.round((done / goal) * 100));
}
export const kpiCell = (done, goal) => `${done == null ? "—" : done}/${goal}`;
// 今週の棒：今週末までの累計目標に対して、どこまで来たか（「あと」と同じ物差し）
export function kpiWeekPct(cumGoal, left) {
  if (left == null) return 0;
  return kpiPct(Math.max(cumGoal - left, 0), cumGoal);
}

const OPEN = new Set(["未着手", "進行中"]);
// タスクの絞り込み：today＝期日が今日以前／week＝7日以内／doing＝進行中／all＝完了・不要以外。期日→優先の順、期日なしは最後
export function filterTasks(rows, view, today) {
  const week = addDays(today, 7);
  const hit = rows.filter((r) => {
    if (!OPEN.has(r.状態)) return false;
    if (view === "today") return !!r.期日 && r.期日 <= today;
    if (view === "week") return !!r.期日 && r.期日 <= week;
    if (view === "doing") return r.状態 === "進行中";
    return true;
  });
  return hit.sort((a, b) => {
    if (a.期日 !== b.期日) {
      if (!a.期日) return 1;
      if (!b.期日) return -1;
      return a.期日 < b.期日 ? -1 : 1;
    }
    return (a.優先 ?? 5) - (b.優先 ?? 5);
  });
}

// ---------- タスク一覧（返信・依頼／ルーティン／約束・フォロー／電話・SMS）。2026-12-04 ----------
// 状態の値（ses.タスク）と画面の呼び名
export const TASK_STATES = [["未着手", "未対応"], ["進行中", "対応中"], ["待ち", "待ち"], ["完了", "対応済み"], ["不要", "削除"]];
export const stateLabel = (v) => (TASK_STATES.find(([k]) => k === v) || [v, v])[1];
const ACTIVE = new Set(["未着手", "進行中"]);
export const SHOWN = new Set(["未着手", "進行中", "待ち"]);

// タスクキーの頭 → どの区分に出すか（昔の「判断」タスクはルーティンに移ったので出さない）
export function sectionOf(t) {
  const head = String(t.タスクキー || "").split(":")[0];
  if (head === "返信") return "reply";
  if (head === "電話") return "call";
  if (["フォロー", "次回", "会う", "月末TEL", "受付"].includes(head)) return "promise";
  return null;
}

// 届いてからの時間。24時間を過ぎたら late。時刻の無い古い行（YYYY-MM-DD）は日数で
export function sinceText(iso, now) {
  const s = String(iso || "");
  if (!s) return { text: "", late: false };
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const days = Math.round((Date.parse(todayStr(now) + "T00:00:00Z") - Date.parse(s + "T00:00:00Z")) / 86400000);
    return { text: days <= 0 ? "今日" : `${days}日`, late: days >= 1 };
  }
  const min = Math.max(Math.floor((now - new Date(s)) / 60000), 0);
  if (min < 60) return { text: `${min}分`, late: false };
  if (min < 48 * 60) return { text: `${Math.floor(min / 60)}時間`, late: min >= 24 * 60 };
  return { text: `${Math.floor(min / 1440)}日`, late: true };
}

// 家PC（Python の isocalendar）と同じ週の名前 "YYYY-Www"
export function isoWeek(ymd) {
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3);       // その週の木曜
  const y = d.getUTCFullYear();
  const w = 1 + Math.floor((d - Date.UTC(y, 0, 1)) / (7 * 86400000));
  return `${y}-W${String(w).padStart(2, "0")}`;
}

const ROUTINE_ORDER = ["判断", "提案", "配信", "返信", "電話", "週目標", "月末TEL"];
// 今日の分（毎日＝今日・毎週＝今週・月末＝今月）を決まった順で
export function todayRoutines(rows, today) {
  const want = new Set([today, isoWeek(today), today.slice(0, 7)]);
  return rows.filter((r) => want.has(r.期間))
    .sort((a, b) => ROUTINE_ORDER.indexOf(a.項目) - ROUTINE_ORDER.indexOf(b.項目));
}
// ✓の数（削除したものは数えない）
export function routineCount(rows) {
  const live = rows.filter((r) => r.状態 !== "不要");
  return { done: live.filter((r) => r.状態 === "済").length, total: live.length };
}
// 毎日の分が全部 ✓ の日が何日続いたか。今日がまだ途中なら今日は数えずに昨日から（家PCが動かなかった日は飛ばす）
export function streak(rows, today) {
  const by = {};
  for (const r of rows) if (r.区分 === "毎日" && r.期間 <= today) (by[r.期間] ||= []).push(r);
  let n = 0;
  for (const d of Object.keys(by).sort().reverse()) {
    if (by[d].every((r) => r.状態 === "済" || r.状態 === "不要")) n++;
    else if (d !== today) break;
  }
  return n;
}

// 受付（画面から頼んだこと）の、タスク・ルーティンごとのいちばん新しい1件（反映待ち・要確認を出す）
export const inboxKey = (r) => (r.種類 === "ルーティン" ? `ルーティン:${(r.中身 || {}).期間}|${(r.中身 || {}).項目}` : (r.中身 || {}).キー);
export function inboxByKey(rows, kinds = ["下書き", "状態", "電話", "ルーティン"]) {
  const m = new Map();
  for (const r of [...rows].sort((a, b) => b.id - a.id)) {
    if (!kinds.includes(r.種類)) continue;
    const k = inboxKey(r);
    if (k && !m.has(k)) m.set(k, r);
  }
  return m;
}

const time = (s) => { const t = Date.parse(s || ""); return Number.isNaN(t) ? 0 : t; };
// 区分の中の並び：返信・電話は新しい順、約束は期日順（期日なしは最後）。待ちはいちばん下
export function sortSection(rows, sec) {
  const wait = (r) => (r.状態 === "待ち" ? 1 : 0);
  return [...rows].sort((a, b) => {
    if (wait(a) !== wait(b)) return wait(a) - wait(b);
    if (sec === "reply") return time((b.詳細 || {}).届いた) - time((a.詳細 || {}).届いた);
    if (sec === "call") return time((b.詳細 || {}).送信) - time((a.詳細 || {}).送信);
    if (a.期日 !== b.期日) {
      if (!a.期日) return 1;
      if (!b.期日) return -1;
      return a.期日 < b.期日 ? -1 : 1;
    }
    return (a.優先 ?? 5) - (b.優先 ?? 5);
  });
}

// 今日やること：返信・電話の未対応/対応中と、期日が今日までの約束・フォロー
export function todoCount(rows, today) {
  return rows.filter((r) => {
    const sec = sectionOf(r);
    if (!sec || !ACTIVE.has(r.状態)) return false;
    return sec !== "promise" || (!!r.期日 && r.期日 <= today);
  }).length;
}

// "090-1234-5678 / 052-000-0000" → 押せる電話番号（tel: には数字と + だけ）
export function telLinks(text) {
  return String(text || "").split("/").map((s) => s.trim()).filter(Boolean)
    .map((label) => ({ label, href: "tel:" + label.replace(/[^\d+]/g, "") }))
    .filter((x) => x.href.length > 4);
}

// ---------- マッチング（今日の提案） ----------

// 元のメールを Gmail で開くリンク（経歴書もここから見る・保存する）。案件の「#2」は1通に複数案件の印なので外す
export function gmailLink(mailId) {
  const id = String(mailId || "").split("#")[0].trim();
  return id ? "https://mail.google.com/mail/u/0/#search/" + encodeURIComponent("rfc822msgid:" + id) : "";
}

// 仕入れた日時（日本時間）と、どれだけ前か。時刻の無い古い行は日付だけ
const JST_PARTS = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function receivedText(dt, d, now) {
  if (dt) {
    const p = Object.fromEntries(JST_PARTS.formatToParts(new Date(dt)).map((x) => [x.type, x.value]));
    return `${p.month}/${p.day} ${p.hour}:${p.minute}（${sinceText(dt, now).text}前）`;
  }
  const s = String(d || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
  const t = sinceText(s, now).text;
  return `${s.slice(5, 7)}/${s.slice(8, 10)}（${t === "今日" ? "今日" : t + "前"}）`;
}

// 一覧の受信日（短く）：時刻があれば 12/04 11:17、なければ 12/04
export function listDate(dt, d) {
  if (dt) {
    const p = Object.fromEntries(JST_PARTS.formatToParts(new Date(dt)).map((x) => [x.type, x.value]));
    return `${p.month}/${p.day} ${p.hour}:${p.minute}`;
  }
  const s = String(d || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s.slice(5, 7)}/${s.slice(8, 10)}` : "";
}

const lines = (s) => String(s || "").split("\n").map((x) => x.trim()).filter(Boolean);

// Claude の評価：印・一言・選んだ理由（仕組み）・一致した点・しない点（確認することも）
export function aiPoints(j, p) {
  j = j || {}; p = p || {};
  let good = lines(j.AIの一致);
  const sk = String(p.一致スキル || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!good.length && sk.length && j.AIの印) good = ["一致スキル：" + sk.join("、")];
  const bad = lines(j.AIの不一致);
  if (String(j.AIのチェック || "").trim()) bad.push("確認：" + String(j.AIのチェック).trim());
  return { mark: j.AIの印 || "", reason: j.AIの理由 || "", why: String(p.仕組みの理由 || "").split("・").map((x) => x.trim()).filter(Boolean), good, bad };
}

// シートと同じ並び：Claude の ○→△→未判定→×、同じ印は順番どおり
const MARK_RANK = { "○": 0, "△": 1, "×": 3 };
export function matchOrder(picks, jm) {
  const r = (p) => MARK_RANK[(jm[p.キー] || {}).AIの印] ?? 2;
  return [...picks].sort((a, b) => r(a) - r(b) || (a.順番 || 0) - (b.順番 || 0));
}

// スキルの文の中で、一致したスキルに印を付ける（英数字の途中では付けない＝JavaScript の Java は付けない）
export function skillSegments(text, matched) {
  const s = String(text || "");
  if (!s) return [];
  const words = String(matched || "").split(/[,、/・\s]+/).map((w) => w.trim()).filter((w) => w.length >= 2 && /^[\p{L}\p{N}.+#-]+$/u.test(w));
  if (!words.length) return [{ t: s, hit: false }];
  const esc = words.sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(?<![A-Za-z0-9])(?:${esc.join("|")})(?![A-Za-z0-9#+])`, "gi");
  const out = [];
  let i = 0;
  for (const m of s.matchAll(re)) {
    if (m.index > i) out.push({ t: s.slice(i, m.index), hit: false });
    out.push({ t: m[0], hit: true });
    i = m.index + m[0].length;
  }
  if (i < s.length) out.push({ t: s.slice(i), hit: false });
  return out;
}

// 上に出す数：Claude の印と、判断
export function matchSummary(picks, jm) {
  const marks = { "○": 0, "△": 0, "×": 0, 未判定: 0 }, judges = {};
  for (const p of picks) {
    const m = (jm[p.キー] || {}).AIの印;
    marks[m in marks ? m : "未判定"]++;
    const v = p.判断 || "未";
    judges[v] = (judges[v] || 0) + 1;
  }
  return { marks, judges };
}

// 案件DB・人材DB の詳細ページ（#/anken/ID・#/jinzai/ID）
export const detailHref = (page, id) => (id ? `#/${page}/${encodeURIComponent(id)}` : "");

// ---------- 案件DB・人材DB の一覧（コックピットの案件タブ・人材タブと同じ中身） ----------
export const START_BUCKETS = ["今月まで", "来月", "再来月", "3か月以上先", "未記載"];
export const PRICE_BUCKETS = ["〜50万", "51〜60万", "61〜70万", "71万〜", "スキル見合い・未記載"];
const CLOSED = new Set(["募集終了", "営業停止"]);

// 言語の札：[名前, 件数] を多い順（同じなら名前順）
export function skillOptions(rows) {
  const n = new Map();
  for (const r of rows) for (const s of r.スキル一覧 || []) n.set(s, (n.get(s) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ja"));
}

// 言語のプルダウンに出すもの（プログラミング言語だけ。工程・DB・クラウド・製品は入れない＝「言葉」欄か行のスキルで絞る）
export const LANGS = ["Java", "JavaScript", "TypeScript", "C#", "C", "C++", ".NET", "VB", "VB.NET", "VBA", "VBScript",
  "Python", "PHP", "Go", "Ruby", "Kotlin", "Swift", "Scala", "Rust", "Dart", "Perl", "R", "Objective-C", "COBOL",
  "PL/I", "PL/1", "PL/SQL", "SQL", "RPG", "ABAP", "Apex", "Shell", "PowerShell", "MATLAB", "Fortran", "HTML/CSS"];
const LANG_SET = new Set(LANGS);
export const langOptions = (rows) => skillOptions(rows).filter(([s]) => LANG_SET.has(s));

// ステータス（家PCの status.py と同じ値。先頭が書いていないときの値）。画面で変えたら受付 → 家PCが status.json とシートへ
export const STATUS = { 案件: ["募集中", "注力", "募集終了"], 人材: ["営業中", "注力人材", "営業停止"] };
export function statusRequest(t, row, value) {
  const k = String((row && row.概要) ?? "").trim(), vs = STATUS[t];
  if (!k || !vs || !vs.includes(value) || value === ((row && row.ステータス) || vs[0])) return null;
  return { 種類: "ステータス", 中身: { 区分: t, 概要: k, ステータス: value } };
}
// 一覧の並び（見出しを押して変える）。受信日は新しいものが上（日時が無ければ日付の朝、どちらも無い手入力は下）
const recvTime = (r) => (r.受信日時 ? Date.parse(r.受信日時) : r.受信日 ? Date.parse(r.受信日 + "T00:00:00+09:00") : -Infinity);
export const LIST_SORTS = { 受信日: recvTime, 単価: (r) => r.単価数値 ?? -1, 開始: (r) => (r.即日 ? "0" : r.開始月 || "9"), マッチ: (r) => r.マッチ数 || 0 };
export const LIST_DESC = { 受信日: true, 単価: true, マッチ: true };
export function sortList(list, sk) {
  sk = LIST_SORTS[sk] ? sk : "受信日";
  const key = LIST_SORTS[sk], d = LIST_DESC[sk] ? -1 : 1;
  return [...list].sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * d || a.行 - b.行; });
}

// 注力（案件＝注力・人材＝注力人材）。配信の清書と今日の提案で優先される（家PCの haishin・today_pick）
export const isFocus = (s) => s === "注力" || s === "注力人材";
export const focusFirst = (list, statusOf) => [...list.filter((x) => isFocus(statusOf(x))), ...list.filter((x) => !isFocus(statusOf(x)))];

// 開始月（"YYYY-MM"）を今日から見た区分に。即日と今月以前は「今月まで」
export function startBucket(r, today) {
  if (r.即日) return START_BUCKETS[0];
  if (!r.開始月) return START_BUCKETS[4];
  const [y, m] = r.開始月.split("-").map(Number);
  const [ty, tm] = today.split("-").map(Number);
  const d = (y - ty) * 12 + (m - tm);
  return START_BUCKETS[d <= 0 ? 0 : d === 1 ? 1 : d === 2 ? 2 : 3];
}

export function priceBucket(n) {
  if (n == null) return PRICE_BUCKETS[4];
  return PRICE_BUCKETS[n <= 50 ? 0 : n <= 60 ? 1 : n <= 70 ? 2 : 3];
}

// f = {days, skill, start, flow, status, price, q}。status を渡さなければ「終了・停止を除く」、"" ならすべて
export function filterList(rows, f, today) {
  const since = f.days ? addDays(today, -f.days) : "";
  const word = (f.q || "").trim().toLowerCase();
  return rows.filter((r) => {
    if (since && r.受信日 && r.受信日 < since) return false;
    if (f.skill && !(r.スキル一覧 || []).includes(f.skill)) return false;
    if (f.start && startBucket(r, today) !== f.start) return false;
    if (f.flow && (r.商流 || r.区分) !== f.flow) return false;
    if (f.status === undefined ? CLOSED.has(r.ステータス) : f.status && r.ステータス !== f.status) return false;
    if (f.price && priceBucket(r.単価数値) !== f.price) return false;
    if (word && ![r.会社, r.概要, r.スキル, (r.スキル一覧 || []).join(" "), r.勤務地, r.属性, r.本文, r.開始, r.単価]
      .some((v) => (v || "").toLowerCase().includes(word))) return false;
    return true;
  });
}
