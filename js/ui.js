import { addDays, todayStr } from "./lib.js";

// 小さな道具。文字は必ず textContent で入れる（メール本文などをそのまま HTML にしない）

export function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}
export const val = (v) => (v == null ? "" : String(v));
// 子を入れ替える。null・false は飛ばす（replaceChildren にそのまま渡すと「null」という字が出る）
export function put(node, ...kids) { node.replaceChildren(...kids.flat().filter((k) => k != null && k !== false)); return node; }
export const short = (s, n) => { s = val(s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n) + "…" : s; };
export const msg = (text, kind) => el("div", { class: "msg " + (kind || "") }, text);
export const pill = (t, kind) => el("span", { class: "pill " + (kind || "") }, t);
// 画面の下に一言（6秒で消える）。kind＝"ng" で赤
export function toast(text, kind) {
  const t = el("div", { class: "toast " + (kind || ""), role: "status" }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 6000);
}
export const ymd = (d) => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
export const daysAgo = (n) => addDays(todayStr(), -n);  // この端末の日付で（UTC だと朝9時前に1日ずれる）
export function kv(obj, keys) {
  const t = el("table");
  for (const k of keys) if (val(obj[k]).trim()) t.append(el("tr", {}, el("th", {}, k), el("td", {}, el("pre", { style: "margin:0;background:none;padding:0;max-height:none" }, val(obj[k])))));
  return t;
}
export function body(text) { return text ? el("details", {}, el("summary", {}, "本文を見る"), el("pre", {}, val(text))) : null; }
export async function q(p) { const { data, error } = await p; if (error) throw error; return data || []; }
export function fail(box, e) { box.replaceChildren(msg("読み込めませんでした：" + (e.message || e), "ng")); }
export const likeSafe = (w) => w.replace(/[%*,()]/g, " ").trim();
export const REASONS = ["単価が合わない", "スキル不足", "場所・通勤", "年齢", "商流・案件側の条件", "時期が合わない", "人材側の都合", "提案済み・重複", "その他"];

// 会社名の一部から候補を出して選ぶ
export async function companyPicker(sb, onPick, placeholder) {
  const inp = el("input", { type: "text", placeholder: placeholder || "会社名（一部でOK）" });
  const list = el("div", { class: "list" });
  let timer;
  inp.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const w = likeSafe(inp.value);
      if (w.length < 2) return list.replaceChildren();
      try {
        const rows = await q(sb.from("会社").select("会社キー,会社名,区分,ランク,最終接触日").ilike("会社名", `%${w}%`).order("区分").limit(15));
        list.replaceChildren(...rows.map((r) => el("div", { style: "cursor:pointer", onclick: () => { inp.value = r["会社名"]; list.replaceChildren(); onPick(r); } },
          r["会社名"], " ", pill(r["区分"]), r["ランク"] ? pill("ランク" + r["ランク"]) : null,
          r["最終接触日"] ? el("span", { class: "sub" }, " 最終接触 " + r["最終接触日"]) : null)));
        if (!rows.length) list.replaceChildren(el("div", { class: "sub" }, "見つかりません"));
      } catch (e) { fail(list, e); }
    }, 300);
  });
  return el("div", {}, inp, list);
}

// 画面から書いた受付の最近15件（反映済／未／要確認）
export function inboxList(sb) {
  const node = el("div", { class: "list" });
  async function reload() {
    try {
      const rows = await q(sb.from("受付").select("id,日時,種類,状態,結果").order("id", { ascending: false }).limit(15));
      node.replaceChildren(...rows.map((r) => el("div", {}, el("span", { class: "sub" }, new Date(r["日時"]).toLocaleString("ja-JP")), " ", pill(r["種類"]),
        pill(r["状態"], r["状態"] === "反映済" ? "ok" : r["状態"] === "要確認" ? "ng" : "warn"), " ", el("span", { class: "sub" }, val(r["結果"])))));
      if (!rows.length) node.replaceChildren(el("div", { class: "sub" }, "まだありません"));
    } catch (e) { fail(node, e); }
  }
  reload();
  return { node, reload };
}
