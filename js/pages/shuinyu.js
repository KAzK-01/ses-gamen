// 手入力（段階①：聞いたニーズ → ✍手入力 → マッチ。一覧・清書の手直しは段階③）
import { el, msg, inboxList } from "../ui.js";

export async function render(box, { sb }) {
  const inbox = inboxList(sb);
  const nk = el("select", {}, el("option", { value: "案件" }, "案件（相手が欲しい人材）"), el("option", { value: "人材" }, "人材（相手が出せる人）"));
  const who = el("input", { type: "text", placeholder: "相手（会社名 担当者）" });
  const src = el("select", {}, ...["対面", "電話", "LINE", "Teams/Zoom"].map((s) => el("option", { value: s }, s)));
  const nmemo = el("textarea", { placeholder: "例：7月～ / Java / 金山 / 2名 / 単価60万まで / BP可" });
  const out = el("div");
  const save = el("button", { class: "btn", onclick: async () => {
    if (!nmemo.value.trim()) return out.replaceChildren(msg("内容を書いてください", "ng"));
    save.disabled = true;
    const { error } = await sb.from("受付").insert({ 種類: "ニーズ", 中身: { 種類: nk.value, 相手: who.value.trim(), メモ: nmemo.value.trim(), 入手: src.value } });
    save.disabled = false;
    if (error) return out.replaceChildren(msg("保存できませんでした：" + error.message, "ng"));
    out.replaceChildren(msg("受け付けました。✍手入力に入り、次の更新でマッチに乗ります。", "ok"));
    nmemo.value = ""; inbox.reload();
  } }, "マッチに流す");
  box.replaceChildren(el("h2", {}, "手入力：聞いたニーズ → マッチ"),
    el("div", { class: "card" },
      el("div", { class: "row" }, nk, src), el("label", {}, "相手"), who, el("label", {}, "内容"), nmemo,
      el("div", { style: "margin-top:10px" }, save), out),
    el("div", { class: "card" }, el("h3", {}, "最近の受付"), inbox.node));
}
