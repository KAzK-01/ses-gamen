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
