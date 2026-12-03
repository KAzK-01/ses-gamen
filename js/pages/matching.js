// マッチング（段階①：今日の15件と判断。全候補・左右表示は段階②）
import { el, val, short, msg, pill, body, q, fail, REASONS } from "../ui.js";

export async function render(box, { sb }) {
  const list = el("div", {}, msg("読み込み中…"));
  box.replaceChildren(el("h2", {}, "マッチング：今日の提案"), list);
  try {
    const picks = await q(sb.from("今日の提案").select("*").order("順番"));
    if (!picks.length) return list.replaceChildren(msg("今日の提案はまだありません（朝の更新のあとに出ます）"));
    const aIds = [...new Set(picks.map((p) => p["案件メールID"]))], jIds = [...new Set(picks.map((p) => p["人材メールID"]))];
    const [an, jn] = await Promise.all([
      q(sb.from("案件").select("メールID,会社名,案件名,場所,スキル,単価,開始,リモート,本文,受信日").in("メールID", aIds)),
      q(sb.from("人材").select("メールID,会社名,区分,頭文字,年齢,最寄駅,スキル,単価,開始,本文,受信日").in("メールID", jIds))]);
    const A = Object.fromEntries(an.map((r) => [r["メールID"], r])), J = Object.fromEntries(jn.map((r) => [r["メールID"], r]));
    list.replaceChildren(el("p", { class: "sub" }, `${picks[0]["日付"] || ""} の15件。判断はシートの次の更新で反映されます。`),
      ...picks.map((p) => card(sb, p, A[p["案件メールID"]] || {}, J[p["人材メールID"]] || {})));
  } catch (e) { fail(list, e); }
}

function card(sb, p, a, j) {
  const judge = el("select", {}, ...["未", "送る", "見送り"].map((v) => el("option", { value: v, selected: v === p["判断"] }, v)));
  if (!["未", "送る", "見送り"].includes(p["判断"])) judge.prepend(el("option", { value: p["判断"], selected: true }, p["判断"]));
  const reason = el("select", {}, el("option", { value: "" }, "（見送り理由）"), ...REASONS.map((r) => el("option", { value: r }, r)));
  const memo = el("input", { type: "text", placeholder: "メモ（任意）" });
  const out = el("span", { class: "sub" });
  const save = el("button", { class: "btn light", onclick: async () => {
    save.disabled = true;
    const v = reason.value && judge.value === "未" ? "見送り" : judge.value;
    const { error } = await sb.from("受付").insert({ 種類: "判断", 中身: { キー: p["キー"], 判断: v, 理由: reason.value, メモ: memo.value } });
    save.disabled = false;
    out.textContent = error ? "保存できませんでした：" + error.message : "受け付けました（家PCが反映します）";
  } }, "保存");
  const kind = p["判断"] === "送る" ? "ok" : p["判断"] === "見送り" ? "ng" : p["判断"] === "未" ? "" : "warn";
  return el("div", { class: "card" },
    el("div", { class: "row" }, el("b", {}, `${p["順番"]}.`), pill(p["判断"] || "未", kind), p["見送り理由"] ? pill(p["見送り理由"]) : null),
    el("div", { class: "two", style: "margin-top:6px" },
      el("div", {}, el("div", { class: "sub" }, `案件（${val(a["会社名"])}）`),
        el("div", {}, short(a["案件名"], 60)),
        el("div", { class: "sub" }, `${short(a["場所"], 30)} / ${short(a["スキル"], 80)} / ${short(a["単価"], 30)}`), body(a["本文"])),
      el("div", {}, el("div", { class: "sub" }, `人材（${val(j["区分"])}・${val(j["会社名"])}）`),
        el("div", {}, `${val(j["頭文字"])} ${j["年齢"] ? j["年齢"] + "歳" : ""} ${val(j["最寄駅"])}`),
        el("div", { class: "sub" }, `${short(j["スキル"], 80)} / ${short(j["単価"], 30)} / ${short(j["開始"], 20)}`), body(j["本文"]))),
    el("div", { class: "row", style: "margin-top:8px" }, judge, reason, memo, save, out));
}
