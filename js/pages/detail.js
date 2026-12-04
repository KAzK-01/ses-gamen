// 案件・人材の詳細（#/anken/メールID・#/jinzai/メールID）。マッチングや検索から開く
import { el, val, msg, q, fail } from "../ui.js";
import { gmailLink, receivedText } from "../lib.js";

const FIELDS = {
  案件: [["会社", "会社名"], ["名前", "案件名"], ["単価", "単価"], ["開始", "開始"], ["場所", "場所"], ["リモート", "リモート"],
    ["年齢・条件", "条件"], ["スキル", "スキル"], ["送り主", "送り主"], ["件名", "件名"], ["添付", "添付"]],
  人材: [["会社", "会社名"], ["区分", "区分"], ["名前", "頭文字"], ["年齢", "年齢"], ["単価", "単価"], ["開始", "開始"], ["場所", "最寄駅"],
    ["リモート", "リモート"], ["条件", "条件"], ["スキル", "スキル"], ["経歴書", "経歴書ファイル"], ["送り主", "送り主"], ["件名", "件名"]],
};

export async function detailPage(box, sb, t, id) {
  const page = t === "人材" ? "jinzai" : "anken";
  const back = el("a", { class: "link", href: `#/${page}` }, `${t}DB の検索へ`);
  box.replaceChildren(el("div", { class: "row" }, back), msg("読み込み中…"));
  try {
    const rows = await q(sb.from(t).select("*").eq("メールID", id).limit(1));
    const r = rows[0];
    if (!r) return box.replaceChildren(el("div", { class: "row" }, back), msg(`この${t}は見つかりません（古いものは消えていることがあります）`));
    const title = t === "人材" ? `${val(r.頭文字)} ${r.年齢 ? r.年齢 + "歳" : ""}`.trim() : val(r.案件名);
    const recv = receivedText(r.受信日時, r.受信日, new Date());
    const dl = el("dl", { class: "fields wide" });
    for (const [k, c] of FIELDS[t]) {
      const v = val(r[c]).trim();
      if (v) dl.append(el("dt", {}, k), el("dd", {}, c === "年齢" ? v + "歳" : v));
    }
    const gm = gmailLink(r.メールID);
    box.replaceChildren(
      el("div", { class: "row" }, back),
      el("article", { class: "card" },
        el("div", { class: "side-h" }, el("span", { class: "tag" }, t), recv ? el("span", { class: "sub" }, "仕入れ " + recv) : null),
        el("h2", { class: "dtitle" }, title || `（${t}名なし）`),
        dl,
        gm ? el("p", {}, el("a", { class: "link", href: gm, target: "_blank", rel: "noopener" },
          t === "人材" && r.経歴書ファイル ? "経歴書・元のメールを Gmail で開く" : "元のメールを Gmail で開く")) : null,
        r.本文 ? el("details", { open: true }, el("summary", {}, "本文"), el("pre", {}, val(r.本文))) : null));
  } catch (e) { fail(box, e); }
}
