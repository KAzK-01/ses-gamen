// タスク一覧（段階①：家PCが作る自動タスクを見るだけ。状態の変更・手で足すのは段階③）
import { el, val, msg, pill, q, fail } from "../ui.js";
import { filterTasks, todayStr } from "../lib.js";

const VIEWS = [["today", "今日"], ["week", "今週"], ["doing", "進行中"], ["all", "すべて"]];
let view = "today";

export async function render(box, { sb, go }) {
  box.replaceChildren(el("h2", {}, "タスク一覧"), msg("読み込み中…"));
  try {
    const rows = await q(sb.from("タスク").select("タスクキー,種類,内容,相手,期日,優先,状態").in("状態", ["未着手", "進行中"])
      .order("期日", { ascending: true, nullsFirst: false }).limit(500));
    const today = todayStr();
    const list = el("div");
    const seg = el("div", { class: "seg" });
    const draw = () => {
      seg.replaceChildren(...VIEWS.map(([v, name]) => el("button", { class: v === view ? "on" : "", onclick: () => { view = v; draw(); } },
        `${name} ${filterTasks(rows, v, today).length}`)));
      const hit = filterTasks(rows, view, today);
      list.replaceChildren(hit.length ? el("div", { class: "card" }, el("div", { class: "list" }, ...hit.map((r) => line(r, today, go))))
        : msg("ありません"));
    };
    draw();
    box.replaceChildren(el("h2", {}, "タスク一覧"),
      el("p", { class: "sub" }, "家PCが30分ごとに作ります。元が片付くと自動で消えます（状態の変更・手で足すのは次の段階で）。"),
      seg, list);
  } catch (e) { fail(box, e); }
}

function line(r, today, go) {
  const late = r.期日 && r.期日 < today;
  const due = r.期日 ? `${+r.期日.slice(5, 7)}/${+r.期日.slice(8, 10)}` : "期日なし";
  const kind = r.種類 === "返信対応" || r.種類 === "要確認" ? "ng" : r.種類 === "電話・SMS" ? "warn" : "";
  const link = r.種類 === "今日の提案" ? el("a", { class: "link", onclick: () => go("matching") }, " → マッチングで判断") : null;
  return el("div", { class: "row" },
    el("span", { class: late ? "late" : "sub", style: "min-width:4.5em" }, due),
    pill(val(r.種類), kind), r.状態 === "進行中" ? pill("進行中", "warn") : null,
    el("span", { style: "flex:1;min-width:12em" }, val(r.内容), link),
    r.相手 ? el("span", { class: "sub" }, val(r.相手)) : null);
}
