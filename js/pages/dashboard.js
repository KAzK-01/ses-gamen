// ダッシュボード：毎月のKPI（今週・週ごと）・今日やること・新着・最近の反応（家PCが30分ごとに作る数字を読む）
import { el, val, short, msg, pill, q, fail } from "../ui.js";
import { todayStr, addDays, ago, kpiLabel, kpiLeft, kpiWeekPct, kpiCell } from "../lib.js";

export async function render(box, { sb, go }) {
  box.replaceChildren(el("h2", {}, "ダッシュボード"), msg("読み込み中…"));
  try {
    const today = todayStr();
    const cnt = (t, since) => sb.from(t).select("メールID", { count: "exact", head: true }).gte("受信日", since)
      .then(({ count, error }) => { if (error) throw error; return count ?? 0; });
    const [rows, a1, j1, a7, j7] = await Promise.all([
      q(sb.from("ダッシュボード").select("中身,作成日時").eq("id", 1)),
      cnt("案件", today), cnt("人材", today), cnt("案件", addDays(today, -6)), cnt("人材", addDays(today, -6))]);
    const d = rows[0] ? rows[0]["中身"] : null;
    if (!d) return box.replaceChildren(el("h2", {}, "ダッシュボード"), msg("まだ数字がありません（家PCの30分ごとの更新のあとに出ます）"));
    box.replaceChildren(el("h2", {}, "ダッシュボード"),
      el("p", { class: "sub" }, `数字は ${ago(rows[0]["作成日時"], new Date())} に家PCが作ったもの`),
      (d.読めなかった || []).length ? msg(`読めなかったもの：${d.読めなかった.join("・")}（そのタスクは前回のまま。次の更新でもう一度読みます）`, "ng") : null,
      ...(d.KPI ? [kpiWeek(d.KPI), kpiMonth(d.KPI, d)] : [month(d)]), todayCard(d.今日 || {}, go),
      el("div", { class: "card" }, el("h3", {}, "新着"),
        el("div", { class: "grid" }, stat("案件 今日", a1), stat("人材 今日", j1), stat("案件 7日", a7), stat("人材 7日", j7))),
      el("div", { class: "two" }, recent(d.最近の反応 || []), top(d.反応のいい会社 || [])));
  } catch (e) { fail(box, e); }
}

function stat(label, n, onclick, kind) {
  return el("div", { class: "card", style: "margin:0" + (onclick ? ";cursor:pointer" : ""), onclick },
    el("div", { class: "sub" }, label), el("div", { class: "num" + (kind ? " " + kind : "") }, val(n)));
}

function month(d) {
  if (!d.目標) return el("div", { class: "card" }, el("h3", {}, "今月"), msg("今月の目標が未設定です（goals.json）"));
  const row = (k) => {
    const goal = d.目標[k] || 0, done = (d.実績 || {})[k] || 0;
    const pct = goal ? Math.min(100, Math.round((done / goal) * 100)) : 0;
    return el("div", { class: "card", style: "margin:0" }, el("div", { class: "sub" }, k),
      el("div", { class: "num" }, `${done} / ${goal}`),
      el("div", { class: "bar-bg" }, el("div", { class: "bar-fg", style: `width:${pct}%` })),
      k === "提案" && d.提案の内訳 ? el("div", { class: "sub" }, d.提案の内訳) : null);
  };
  const pk = d.ペース === "順調" ? "ok" : d.ペース === "遅れ" ? "ng" : d.ペース === "やや遅れ" ? "warn" : "";
  return el("div", { class: "card" },
    el("div", { class: "row" }, el("h3", { style: "margin:0" }, `今月（${val(d.月)}）`), pill("ペース " + val(d.ペース), pk),
      el("span", { class: "sub" }, `残り ${val(d.残り営業日)} 営業日`),
      d.今日のノルマ ? el("b", {}, `今日の提案ノルマ ${d.今日のノルマ.提案} 件`) : null),
    el("div", { class: "grid", style: "margin-top:10px" }, row("成約"), row("面談"), row("提案")));
}

const paceKind = (p) => (p === "順調" ? "ok" : p === "遅れ" ? "ng" : p === "やや遅れ" ? "warn" : "");

// 今週のKPI：今週の実績/目標と、先週までの遅れも入れた「今週あと何件」
function kpiWeek(k) {
  const w = k.週[k.今週];
  if (!w) return null;
  const one = (name) => {
    const done = w.実績[name], goal = w.目標[name], n = (k.今週あと || {})[name], left = kpiLeft(n);
    return el("div", { class: "card", style: "margin:0" },
      el("div", { class: "row" }, el("span", { class: "sub" }, kpiLabel(name)), pill(left.text, left.kind)),
      el("div", { class: "num" }, kpiCell(done, goal)),
      el("div", { class: "bar-bg" }, el("div", { class: "bar-fg", style: `width:${kpiWeekPct(w.累計目標[name], n)}%` })));
  };
  return el("div", { class: "card" },
    el("div", { class: "row" }, el("h3", { style: "margin:0" }, `今週のKPI（第${w.週}週 ${w.期間}）`),
      el("span", { class: "sub" }, `今週の残り ${val(k.今週の残り営業日)} 営業日`)),
    el("p", { class: "sub", style: "margin:4px 0 0" }, "大きい数字は今週の実績/今週の目標。「あと」は先週までの遅れも足した、今週末までに必要な数です。"),
    el("div", { class: "grid", style: "margin-top:10px" }, ...k.項目.map(one)));
}

// 今月のKPI：週ごとの表（過ぎた週は届いたら緑・届かなければ赤、先の週は目標だけ）
function kpiMonth(k, d) {
  const now = k.今週;
  const head = el("tr", {}, el("th", {}, ""), el("th", {}, "今月"),
    ...k.週.map((w, i) => el("th", { class: i === now ? "now" : "" }, `第${w.週}週`,
      el("div", { class: "sub" }, `${w.期間}（${w.営業日}日）`))));
  const cell = (w, i, name) => {
    const done = w.実績[name], goal = w.目標[name];
    if (now != null && i > now) return el("td", { class: "sub" }, `目標 ${goal}`);
    const kind = done == null ? "" : done >= goal ? "ok" : i === now ? "" : "ng";
    return el("td", { class: [i === now ? "now" : "", kind].join(" ").trim() }, kpiCell(done, goal));
  };
  const rows = k.項目.map((name) => el("tr", {}, el("th", {}, kpiLabel(name)),
    el("td", {}, el("b", {}, kpiCell(k.月実績[name], k.月目標[name]))),
    ...k.週.map((w, i) => cell(w, i, name))));
  const noApo = k.項目.includes("アポ") && k.月実績.アポ == null;
  return el("div", { class: "card" },
    el("div", { class: "row" }, el("h3", { style: "margin:0" }, `今月のKPI（${val(k.月)}）`),
      d.ペース ? pill("提案ペース " + val(d.ペース), paceKind(d.ペース)) : null,
      el("span", { class: "sub" }, `営業日 ${k.営業日.経過}/${k.営業日.全体} 経過`),
      d.今日のノルマ ? el("b", {}, `今日の提案ノルマ ${d.今日のノルマ.提案} 件`) : null),
    noApo ? msg("アポは顧客台帳が読めなかったので、今回は数えていません（次の更新でもう一度読みます）", "ng") : null,
    el("div", { class: "scroll", style: "margin-top:8px" }, el("table", { class: "kpi" }, head, ...rows)),
    el("p", { class: "sub", style: "margin:8px 0 0" },
      `数え方：提案は個別の提案メール（宛先ごと${d.提案の内訳 ? "・" + d.提案の内訳 : ""}）／配信は同じ日・同じ件名で1本（技術者紹介＝人材、案件紹介＝案件）／`
      + "面談・成約は提案台帳の反応（面談調整・決定）／アポは顧客リストの面談日（会った日）。週の目標は営業日（土日祝・年末年始を除く）で割り振り、端数は前の週に寄せています。"));
}

function todayCard(t, go) {
  const toTasks = () => go("tasks");
  return el("div", { class: "card" }, el("h3", {}, "今日やること"),
    el("div", { class: "grid" },
      stat("今日までのタスク", t.タスク ?? 0, toTasks),
      stat("期限切れ", t.期限切れ ?? 0, toTasks, t.期限切れ ? "late" : ""),
      stat("返信の未対応", t.返信未対応 ?? 0, toTasks),
      stat("電話・SMSの残り", t.電話SMS ?? 0, toTasks),
      stat("今日の提案 未判断", t.未判断 ?? 0, () => go("matching"))));
}

function recent(rs) {
  return el("div", { class: "card" }, el("h3", {}, "最近の反応"),
    rs.length ? el("div", { class: "list" }, ...rs.map((r) => el("div", {},
      el("span", { class: "sub" }, val(r.日付)), " ", pill(val(r.反応) || "返信", r.反応 === "面談調整" || r.反応 === "決定" ? "ok" : r.反応 === "見送り" ? "ng" : ""),
      " ", val(r.会社), r.要旨 ? el("div", { class: "sub" }, short(r.要旨, 80)) : null)))
      : el("p", { class: "sub" }, "まだありません"));
}

function top(rs) {
  return el("div", { class: "card" }, el("h3", {}, "反応のいい会社（180日）"),
    rs.length ? el("div", { class: "list" }, ...rs.map((r) => el("div", {}, val(r.会社), " ",
      el("span", { class: "sub" }, `面談 ${r.面談}・返信 ${r.返信}`))))
      : el("p", { class: "sub" }, "まだありません"));
}
