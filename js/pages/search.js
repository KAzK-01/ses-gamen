// 案件DB・人材DB 共通の検索（過去メール全部から）。一覧（dblist.js）の「過去メールから探す」で開く
import { el, val, short, msg, body, q, fail, likeSafe, daysAgo } from "../ui.js";
import { detailHref } from "../lib.js";

export function searchPage(box, sb, t) {
  const words = el("input", { type: "text", placeholder: "例：Java 名古屋（空白で区切ると全部ふくむもの）" });
  const days = el("select", {}, ...[["30", "30日"], ["90", "90日"], ["365", "1年"], ["0", "全部"]].map(([v, x]) => el("option", { value: v }, x)));
  const list = el("div");
  const go = async () => {
    list.replaceChildren(msg("さがしています…"));
    try {
      let qb = sb.from(t).select(t === "人材" ? "メールID,受信日,会社名,区分,頭文字,年齢,最寄駅,スキル,単価,開始,本文" : "メールID,受信日,会社名,案件名,場所,スキル,単価,開始,リモート,本文");
      for (const w of words.value.split(/\s+/).map(likeSafe).filter(Boolean)) qb = qb.or(`スキル.ilike.*${w}*,本文.ilike.*${w}*`);
      if (days.value !== "0") qb = qb.gte("受信日", daysAgo(+days.value));
      const rows = await q(qb.order("受信日", { ascending: false }).limit(50));
      list.replaceChildren(el("p", { class: "sub" }, `${rows.length}件${rows.length === 50 ? "（新しい50件まで）" : ""}`),
        ...rows.map((r) => el("div", { class: "card" },
          el("div", {}, el("span", { class: "sub" }, `${val(r["受信日"])} ${val(r["会社名"])}`), " ",
            el("a", { class: "link strong", href: detailHref(t === "人材" ? "jinzai" : "anken", r["メールID"]) },
              t === "人材" ? `${val(r["区分"])} ${val(r["頭文字"])} ${r["年齢"] ? r["年齢"] + "歳" : ""} ${val(r["最寄駅"])}` : `${short(r["案件名"], 50) || "（案件名なし）"} ${val(r["場所"])}`)),
          el("div", { class: "sub" }, `${short(r["スキル"], 100)} / ${short(r["単価"], 30)} / ${short(r["開始"], 20)}`), body(r["本文"]))));
    } catch (e) { fail(list, e); }
  };
  words.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  box.replaceChildren(el("h2", {}, `${t}DB：過去メールから探す`),
    el("div", { class: "card" }, el("div", { class: "row" }, days), el("div", { style: "margin-top:8px" }, words),
      el("div", { style: "margin-top:8px" }, el("button", { class: "btn", onclick: go }, "さがす"))), list);
  go();
}
