// 案件DB・人材DB の一覧（コックピットの案件タブ・人材タブと同じ中身。家PCが30分ごとに写す）
// 言語の札・プルダウンの絞り込み・マッチ数。概要を押すと詳細、過去メールは前の検索で
import { el, val, short, msg, pill, q, fail, put, toast } from "../ui.js";
import { searchPage } from "./search.js";
import { langOptions, LANGS, STATUS, statusRequest, isFocus, filterList, START_BUCKETS, PRICE_BUCKETS, listDate, detailHref, todayStr } from "../lib.js";

export const LIST = {
  案件: { table: "案件一覧", page: "anken", flow: [["PPのみ", "PPのみ（自社社員まで）"], ["BP可", "BP可"]],
    status: STATUS.案件, open: "終了を除く", unit: "人" },
  人材: { table: "人材一覧", page: "jinzai", flow: [["PP", "自社PP"], ["BP", "BP"]],
    status: STATUS.人材, open: "停止を除く", unit: "件" },
};
const tone = (t, s) => (s.startsWith("注力") ? "warn" : STATUS[t][2] === s ? "" : "ok");

// ステータスを変えるプルダウン（概要が無い行はキーが無いので札だけ）。変えたら受付へ → 家PCが1〜2分で status.json とシートに入れる
export function statusSelect(sb, t, row, onSaved) {
  const cur = val(row.ステータス) || STATUS[t][0];
  if (!val(row.概要).trim()) return pill(cur, tone(t, cur));
  const s = el("select", { class: "stsel " + tone(t, cur), "aria-label": "ステータス", onchange: async () => {
    const req = statusRequest(t, row, s.value);
    if (!req) return;
    s.disabled = true;
    const { error } = await sb.from("受付").insert(req);
    s.disabled = false;
    if (error) { s.value = val(row.ステータス) || STATUS[t][0]; toast(`変えられませんでした：${error.message}`, "ng"); return; }
    s.className = "stsel " + tone(t, s.value);
    toast(`「${s.value}」にしました（家PCが1〜2分でシートにも入れます）`);
    onSaved(s.value);
  } }, ...STATUS[t].map((v) => el("option", { value: v, selected: v === cur }, v)));
  return s;
}
const COLS = ["受信日", "会社", "概要", "スキル", "単価", "ステータス", "勤務地", "開始", "リモート", "属性", "マッチ", "本文"];
const SORTS = { 受信日: (r) => r.行, 単価: (r) => r.単価数値 ?? -1, 開始: (r) => (r.即日 ? "0" : r.開始月 || "9"), マッチ: (r) => r.マッチ数 || 0 };
const DESC = { 単価: true, マッチ: true };

const load = (k) => { try { return JSON.parse(sessionStorage.getItem(k)) || {}; } catch { return {}; } };
const keep = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できなくても動く */ } };

function select(label, value, opts, on) {
  const s = el("select", { onchange: () => on(s.value) }, ...opts.map(([v, t]) => el("option", { value: v, selected: v === value }, t)));
  return el("label", { class: "fl" }, el("span", {}, label), s);
}

export async function listPage(box, sb, t) {
  const C = LIST[t];
  const KEY = "dblist:" + t;
  let rows;
  box.replaceChildren(el("h2", {}, `${t}DB`), msg("読み込み中…"));
  try {
    rows = await q(sb.from(C.table).select("*").order("行"));
  } catch (e) { return fail(box, e); }
  const today = todayStr();
  const f = load(KEY);                 // {days, skill, start, flow, status, price, q, sort}
  const head = el("div", { class: "dbhead" });
  const filters = el("div", { class: "card dbf" });
  const langBox = el("span", { class: "flw" });   // 言語のプルダウン（数は今の他の条件で数えるので paintBody で作る）
  const wrap = el("div", { class: "dbwrap" });
  const foot = el("p", { class: "sub" }, "35日より前のメールは ",
    el("button", { class: "linkbtn", onclick: () => oldSearch() }, "過去メールから探す"), "（前の検索）");

  function set(k, v) { if (v === "" && k !== "status") delete f[k]; else f[k] = v; keep(KEY, f); paint(); }

  function oldSearch() {
    const sw = el("div");
    box.replaceChildren(el("p", {}, el("button", { class: "linkbtn", onclick: () => listPage(box, sb, t) }, `${t}DB の一覧へ戻る`)), sw);
    searchPage(sw, sb, t);
  }

  function paintFilters() {
    const st = f.status === undefined ? "_open" : f.status;
    filters.replaceChildren(el("div", { class: "frow" },
      select("期間", String(f.days || ""), [["", "全部（35日）"], ["21", "21日（マッチ対象）"], ["7", "7日"]], (v) => set("days", v ? +v : "")),
      select("開始", f.start || "", [["", "すべて"], ...START_BUCKETS.map((b) => [b, b === "今月まで" ? "今月まで（即日含む）" : b])], (v) => set("start", v)),
      langBox,
      select("商流", f.flow || "", [["", "すべて"], ...C.flow], (v) => set("flow", v)),
      select("ステータス", st, [["_open", C.open], ["", "すべて"], ...C.status.map((s) => [s, s])], (v) => {
        if (v === "_open") { delete f.status; keep(KEY, f); paint(); } else set("status", v);
      }),
      select("単価", f.price || "", [["", "すべて"], ...PRICE_BUCKETS.map((b) => [b, b])], (v) => set("price", v)),
      el("label", { class: "fl grow" }, el("span", {}, "言葉"),
        el("input", { type: "search", value: f.q || "", placeholder: "会社・勤務地・本文など", oninput: (e) => { f.q = e.target.value; keep(KEY, f); paintBody(); } })),
      el("button", { class: "btn light small", onclick: () => { for (const k of Object.keys(f)) if (k !== "sort") delete f[k]; keep(KEY, f); paint(); } }, "条件をクリア")));
  }

  // 言語だけのプルダウン。行のスキル（テスト・AWS など）を押して絞ったときは、その1つを足して選んだ形で出す
  function paintLangs(base) {
    const opts = langOptions(base), cur = f.skill || "";
    const extra = cur && !opts.some(([s]) => s === cur) ? [[cur, LANGS.includes(cur) ? `${cur}（0）` : cur]] : [];
    put(langBox, select("言語", cur, [["", `すべて（${base.length}）`], ...opts.map(([s, n]) => [s, `${s}（${n}）`]), ...extra], (v) => set("skill", v)));
  }

  function cell(r, c) {
    if (c === "受信日") return el("td", { class: "nw" }, listDate(r.受信日時, r.受信日));
    if (c === "会社") return el("td", { class: "co" }, short(r.会社, 24));
    if (c === "概要") {
      const tags = [r.区分 === "PP" ? el("span", { class: "tg pp" }, "自社PP") : null, r.商流 === "PPのみ" ? el("span", { class: "tg pp" }, "PPのみ") : null];
      const name = short(r.概要, 60) || `（${t}名なし）`;
      return el("td", { class: "ov" }, ...tags, r.メールID ? el("a", { class: "link strong", href: detailHref(C.page, r.メールID) }, name) : el("span", {}, name, el("span", { class: "sub" }, " 手入力")));
    }
    if (c === "スキル") {
      const s = r.スキル一覧 || [];
      return el("td", { class: "sk" }, ...s.slice(0, 6).map((x) => el("button", { class: "chip" + (x === f.skill ? " on" : ""), title: x + " で絞る", onclick: () => set("skill", x) }, x)),
        s.length > 6 ? el("span", { class: "sub" }, ` +${s.length - 6}`) : null);
    }
    if (c === "ステータス") {
      const k = val(r.概要).trim();
      return el("td", { class: "nw" }, statusSelect(sb, t, r, (v) => { for (const x of rows) if (val(x.概要).trim() === k) x.ステータス = v; paintBody(); }));
    }
    if (c === "マッチ") {
      return el("td", { class: "nw num-c" }, r.マッチ数 && r.メールID ? el("a", { class: "link", href: detailHref(C.page, r.メールID) }, `${r.マッチ数}${C.unit}`) : el("span", { class: "sub" }, "—"));
    }
    if (c === "本文") {
      return el("td", { class: "nw" }, r.本文 ? el("button", { class: "linkbtn", "aria-expanded": "false", onclick: (e) => toggleBody(e.currentTarget, r) }, "開く") : null);
    }
    const v = { 単価: r.単価, 勤務地: r.勤務地, 開始: r.開始, リモート: r.リモート, 属性: r.属性 }[c];
    return el("td", { class: c === "属性" ? "at" : "" }, short(v, c === "属性" ? 40 : 24));
  }

  function toggleBody(btn, r) {
    const tr = btn.closest("tr");
    const open = tr.nextElementSibling && tr.nextElementSibling.classList.contains("bodyrow");
    if (open) tr.nextElementSibling.remove();
    else tr.after(el("tr", { class: "bodyrow" }, el("td", { colspan: COLS.length }, el("pre", {}, val(r.本文)))));
    btn.textContent = open ? "開く" : "閉じる";
    btn.setAttribute("aria-expanded", String(!open));
  }

  function paintBody() {
    const base = filterList(rows, { ...f, skill: "" }, today);
    const shown = f.skill ? base.filter((r) => (r.スキル一覧 || []).includes(f.skill)) : base;
    const sk = f.sort && SORTS[f.sort] ? f.sort : "受信日";
    const key = SORTS[sk];
    const list = [...shown].sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * (DESC[sk] ? -1 : 1) || a.行 - b.行; });
    paintLangs(base);
    const made = rows[0] && rows[0].写した日時;
    const old = made && Date.now() - new Date(made).getTime() > 3 * 3600000;
    put(head, el("h2", {}, `${t}DB`),
      el("span", { class: "sub" }, `${rows.length}件中 `, el("b", { class: "cnt" }, String(list.length)), "件"),
      made ? el("span", { class: old ? "sub late" : "sub" }, `${listDate(made)} の一覧${old ? "（古いままです。家PCの更新を確かめてください）" : ""}`) : null);
    const th = (c) => SORTS[c]
      ? el("th", { "aria-sort": sk === c ? (DESC[c] ? "descending" : "ascending") : "none" },
        el("button", { class: "thb", onclick: () => { f.sort = c; keep(KEY, f); paintBody(); } }, c, sk === c ? (DESC[c] ? " ▼" : " ▲") : ""))
      : el("th", {}, c);
    wrap.replaceChildren(list.length
      ? el("table", { class: "db" }, el("thead", {}, el("tr", {}, ...COLS.map(th))),
        el("tbody", {}, ...list.map((r) => el("tr", { class: isFocus(r.ステータス) ? "focus" : "" }, ...COLS.map((c) => cell(r, c))))))
      : msg(rows.length ? "この条件に合う行はありません。条件を外してみてください" : `まだ一覧がありません（家PCが30分ごとに写します）`));
  }

  function paint() { paintFilters(); paintBody(); }
  box.replaceChildren(head, filters, wrap, foot);
  paint();
}
