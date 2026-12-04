// 案件・人材の詳細（#/anken/メールID・#/jinzai/メールID）。一覧・マッチング・検索から開く
// 元のメール（案件・人材）が無い行（手入力・自社PP）は一覧の行で出す。下に「合いそうな相手」（マッチ候補）
import { el, val, msg, q, fail, put } from "../ui.js";
import { gmailLink, receivedText, detailHref, isFocus, focusFirst } from "../lib.js";
import { LIST, statusSelect } from "./dblist.js";

const FIELDS = {
  案件: [["会社", "会社名"], ["名前", "案件名"], ["単価", "単価"], ["開始", "開始"], ["場所", "場所"], ["リモート", "リモート"],
    ["年齢・条件", "条件"], ["スキル", "スキル"], ["送り主", "送り主"], ["件名", "件名"], ["添付", "添付"]],
  人材: [["会社", "会社名"], ["区分", "区分"], ["名前", "頭文字"], ["年齢", "年齢"], ["単価", "単価"], ["開始", "開始"], ["場所", "最寄駅"],
    ["リモート", "リモート"], ["条件", "条件"], ["スキル", "スキル"], ["経歴書", "経歴書ファイル"], ["送り主", "送り主"], ["件名", "件名"]],
};
const LIST_FIELDS = [["会社", "会社"], ["概要", "概要"], ["単価", "単価"], ["開始", "開始"], ["勤務地", "勤務地"], ["リモート", "リモート"],
  ["属性", "属性"], ["スキル", "スキル"]];

// 合いそうな相手（家PCのマッチと同じ：直近21日・東海・条件で外したものは出ない）。注力を先頭に（同じ中は点数順）
async function matches(sb, t, id) {
  const other = t === "案件" ? "人材" : "案件";
  const O = LIST[other];
  const box = el("section", { class: "card" }, el("h3", { class: "mh" }, `合いそうな${other}`), msg("読み込み中…"));
  (async () => {
    try {
      const cs = await q(sb.from("マッチ候補").select("*").eq(t === "案件" ? "案件メールID" : "人材メールID", id).order("点数", { ascending: false }).limit(30));
      const ids = cs.map((c) => (t === "案件" ? c.人材メールID : c.案件メールID)).filter(Boolean);
      const rows = ids.length ? await q(sb.from(O.table).select("メールID,会社,概要,単価,勤務地,開始,区分,商流,ステータス").in("メールID", ids)) : [];
      const by = new Map(rows.map((r) => [r.メールID, r]));
      const oidOf = (c) => (t === "案件" ? c.人材メールID : c.案件メールID);
      const items = focusFirst(cs, (c) => (by.get(oidOf(c)) || {}).ステータス).map((c) => {
        const oid = oidOf(c);
        const r = by.get(oid) || {};
        return el("li", { class: "mi" },
          el("span", { class: "score", title: "仕組みの点数" }, String(c.点数 ?? "")),
          el("div", { class: "mi-b" },
            el("div", {}, isFocus(r.ステータス) ? el("span", { class: "tg fo" }, "★注力") : null,
              r.区分 === "PP" ? el("span", { class: "tg pp" }, "自社PP") : null,
              oid ? el("a", { class: "link strong", href: detailHref(O.page, oid) }, val(r.概要) || `（${other}名なし）`) : val(r.概要),
              el("span", { class: "sub" }, `　${[r.会社, other === "人材" ? c.単価人材 : c.単価案件, r.勤務地, r.開始].filter(Boolean).join(" ／ ")}`)),
            el("div", { class: "mwhy" }, ...val(c.一致スキル).split(",").filter(Boolean).map((s) => el("span", { class: "chip ok" }, s)),
              c.補足 ? el("span", { class: "sub" }, c.補足) : null)));
      });
      box.replaceChildren(el("h3", { class: "mh" }, `合いそうな${other}`, el("span", { class: "sub" }, `　${cs.length}${LIST[t].unit}・点数の高い順`)),
        cs.length ? el("ul", { class: "mlist" }, ...items) : msg(`いまの一覧（直近21日）では、合いそうな${other}は見つかっていません`));
    } catch (e) { fail(box, e); }
  })();
  return box;
}

export async function detailPage(box, sb, t, id) {
  const C = LIST[t];
  const back = el("a", { class: "link", href: `#/${C.page}` }, `${t}DB の一覧へ`);
  box.replaceChildren(el("div", { class: "row" }, back), msg("読み込み中…"));
  try {
    const [raw, li] = await Promise.all([q(sb.from(t).select("*").eq("メールID", id).limit(1)), q(sb.from(C.table).select("*").eq("メールID", id).limit(1))]);
    const r = raw[0], l = li[0];
    if (!r && !l) return box.replaceChildren(el("div", { class: "row" }, back), msg(`この${t}は見つかりません（古いものは消えていることがあります）`));
    const title = r ? (t === "人材" ? `${val(r.頭文字)} ${r.年齢 ? r.年齢 + "歳" : ""}`.trim() : val(r.案件名)) : val(l.概要);
    const recv = receivedText((r && r.受信日時) || (l && l.受信日時), (r && r.受信日) || (l && l.受信日), new Date());
    const dl = el("dl", { class: "fields wide" });
    for (const [k, c] of r ? FIELDS[t] : LIST_FIELDS) {
      const v = val((r || l)[c]).trim();
      if (v) dl.append(el("dt", {}, k), el("dd", {}, c === "年齢" ? v + "歳" : v));
    }
    const gm = gmailLink(id);
    const text = (r && r.本文) || (l && l.本文);
    put(box, 
      el("div", { class: "row" }, back),
      el("article", { class: "card" },
        el("div", { class: "side-h" }, el("span", {},
          el("span", { class: "tag" }, t), " ",
          l ? statusSelect(sb, t, l, (v) => { l.ステータス = v; }) : null,
          l && l.商流 === "PPのみ" ? el("span", { class: "tg pp" }, "PPのみ（自社社員まで）") : null,
          l && l.区分 === "PP" ? el("span", { class: "tg pp" }, "自社PP") : null),
        recv ? el("span", { class: "sub" }, "仕入れ " + recv) : null),
        el("h2", { class: "dtitle" }, title || `（${t}名なし）`),
        dl,
        r && gm ? el("p", {}, el("a", { class: "link", href: gm, target: "_blank", rel: "noopener" },
          t === "人材" && r.経歴書ファイル ? "経歴書・元のメールを Gmail で開く" : "元のメールを Gmail で開く")) : null,
        text ? el("details", { open: true }, el("summary", {}, "本文"), el("pre", {}, val(text))) : null),
      l ? await matches(sb, t, id) : null);
  } catch (e) { fail(box, e); }
}
