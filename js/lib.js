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

// 家PCが最後に Supabase へ写した時刻から、動いているかを判断する
export function pcStatus(lastIso, now) {
  if (!lastIso) return { ok: false, text: "まだ写しがありません" };
  const t = new Date(lastIso);
  const min = Math.floor((now - t) / 60000);
  if (min <= 90) return { ok: true, text: `最終更新 ${Math.max(min, 0)}分前` };
  return { ok: false, text: `家PCが止まっているかも（最終 ${t.getMonth() + 1}/${t.getDate()} ${pad(t.getHours())}:${pad(t.getMinutes())}）` };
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
