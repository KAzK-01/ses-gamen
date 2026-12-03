// 顧客リスト（段階①：会社カルテ＋打ち合わせメモ。一覧・絞り込み・編集は段階④）
import { el, val, short, msg, pill, kv, body, q, fail, likeSafe, daysAgo, ymd, companyPicker, inboxList } from "../ui.js";
import { todayStr } from "../lib.js";

export async function render(box, ctx, id) {
  const { sb } = ctx;
  const karteBox = el("div");
  const inbox = inboxList(sb);
  box.replaceChildren(el("h2", {}, "顧客リスト：会社カルテ"),
    // 選んだらその場でカルテを出す（ページを作り直すと下の打ち合わせメモの書きかけが消えるため）。URL だけ合わせる
    el("div", { class: "card" }, await companyPicker(sb, (c) => {
      history.replaceState(null, "", `#/kokyaku/${encodeURIComponent(c["会社キー"])}`);
      karte(sb, c, karteBox);
    })),
    karteBox,
    await memoForm(sb, inbox.reload),
    el("div", { class: "card" }, el("h3", {}, "最近の受付"), inbox.node));
  if (id) {
    try {
      const rows = await q(sb.from("会社").select("会社キー,会社名").eq("会社キー", id).limit(1));
      if (rows.length) await karte(sb, rows[0], karteBox);
      else karteBox.replaceChildren(msg("その会社は見つかりません", "ng"));
    } catch (e) { fail(karteBox, e); }
  }
}

async function karte(sb, c, box) {
  box.replaceChildren(msg("読み込み中…"));
  try {
    const key = c["会社キー"], name = c["会社名"];
    const since = daysAgo(90);
    const [co, ppl, rec, an, jn, sent] = await Promise.all([
      q(sb.from("会社").select("*").eq("会社キー", key)),
      q(sb.from("担当者").select("氏名,役職,メール,電話").eq("会社キー", key)),
      q(sb.from("やりとり").select("日付,種類,話した内容,出てきた案件,出てきた人材,次にやること").eq("会社キー", key).order("日付", { ascending: false }).limit(20)),
      q(sb.from("案件").select("受信日,案件名,場所,スキル,単価,本文").eq("会社キー", key).gte("受信日", since).order("受信日", { ascending: false }).limit(10)),
      q(sb.from("人材").select("受信日,頭文字,年齢,最寄駅,スキル,単価,本文").eq("会社キー", key).gte("受信日", since).order("受信日", { ascending: false }).limit(10)),
      q(sb.from("提案台帳").select("送信日時,種別,件名,反応,返信要旨").ilike("宛先会社", `%${likeSafe(name).slice(0, 12)}%`).order("送信日時", { ascending: false }).limit(15))]);
    const x = co[0] || {};
    box.replaceChildren(
      el("div", { class: "card" }, el("h3", {}, name), kv(x, ["区分", "ランク", "スタンス", "タグ", "取引状況", "商流", "得意な技術・業界", "単価感", "最終接触日", "住所", "備考"])),
      el("div", { class: "card" }, el("h3", {}, `担当者 ${ppl.length}人`),
        el("div", { class: "list" }, ...ppl.map((p) => el("div", {}, `${val(p["氏名"])} ${val(p["役職"])}`, el("div", { class: "sub" }, `${val(p["メール"])} ${val(p["電話"])}`))))),
      el("div", { class: "card" }, el("h3", {}, `やりとり（新しい順）`),
        rec.length ? el("div", { class: "list" }, ...rec.map((r) => el("div", {}, el("b", {}, val(r["日付"])), " ", pill(val(r["種類"]) || "記録"),
          el("div", {}, val(r["話した内容"])), r["次にやること"] ? el("div", { class: "sub" }, "次：" + r["次にやること"]) : null))) : el("p", { class: "sub" }, "記録なし")),
      el("div", { class: "card" }, el("h3", {}, `送った提案・配信（${sent.length}）`),
        el("div", { class: "list" }, ...sent.map((s) => el("div", {}, el("span", { class: "sub" }, val(s["送信日時"]).slice(0, 10)), " ", pill(val(s["種別"])),
          pill(val(s["反応"]), s["反応"] === "面談調整" || s["反応"] === "決定" ? "ok" : s["反応"] === "見送り" ? "ng" : ""), " ", short(s["件名"], 50),
          s["返信要旨"] ? el("div", { class: "sub" }, short(s["返信要旨"], 120)) : null)))),
      el("div", { class: "two" },
        el("div", { class: "card" }, el("h3", {}, `90日の案件メール ${an.length}件`), el("div", { class: "list" }, ...an.map((r) =>
          el("div", {}, el("span", { class: "sub" }, val(r["受信日"])), " ", short(r["案件名"], 40), el("div", { class: "sub" }, short(r["スキル"], 60)), body(r["本文"]))))),
        el("div", { class: "card" }, el("h3", {}, `90日の人材メール ${jn.length}件`), el("div", { class: "list" }, ...jn.map((r) =>
          el("div", {}, el("span", { class: "sub" }, val(r["受信日"])), ` ${val(r["頭文字"])} ${r["年齢"] ? r["年齢"] + "歳" : ""} ${val(r["最寄駅"])}`,
            el("div", { class: "sub" }, short(r["スキル"], 60)), body(r["本文"])))))));
  } catch (e) { fail(box, e); }
}

// 打ち合わせメモ → 受付 → 家PC（uketsuke.py）が台帳シートへ
async function memoForm(sb, reloadInbox) {
  let picked = null;
  const day = el("input", { type: "date", value: todayStr() });
  const memo = el("textarea", { placeholder: "話したこと（そのまま台帳のメモに日付つきで足されます）" });
  const nxtDay = el("input", { type: "date" });
  const nxtText = el("input", { type: "text", placeholder: "次にやること（例：人材リストを送る）" });
  const out = el("div");
  const save = el("button", { class: "btn", onclick: async () => {
    if (!picked) return out.replaceChildren(msg("会社を選んでください", "ng"));
    let nxt = "";
    if (nxtText.value.trim()) {
      if (!nxtDay.value) return out.replaceChildren(msg("次にやることの期日を入れてください", "ng"));
      const d = new Date(nxtDay.value);
      nxt = `${d.getMonth() + 1}/${d.getDate()} ${nxtText.value.trim()}`;
    }
    const 中身 = { 会社名: picked["会社名"], 面談日: day.value ? ymd(new Date(day.value)) : "", メモ: memo.value.trim(), 次回アクション: nxt };
    save.disabled = true;
    const { error } = await sb.from("受付").insert({ 種類: "メモ", 中身 });
    save.disabled = false;
    if (error) return out.replaceChildren(msg("保存できませんでした：" + error.message, "ng"));
    out.replaceChildren(msg("受け付けました。家PCが2分ほどで台帳シートに書きます。", "ok"));
    memo.value = ""; nxtText.value = ""; nxtDay.value = ""; reloadInbox();
  } }, "台帳に書く");
  return el("div", { class: "card" }, el("h3", {}, "打ち合わせメモ → 顧客台帳"),
    el("label", {}, "会社"), await companyPicker(sb, (c) => { picked = c; }, "会社名（一部でOK）→ 候補から選ぶ"),
    el("label", {}, "会った日（面談日）"), day, el("label", {}, "メモ"), memo,
    el("label", {}, "次にやること（期日と内容）"), el("div", { class: "row" }, nxtDay, el("div", { style: "flex:1;min-width:200px" }, nxtText)),
    el("div", { style: "margin-top:10px" }, save), out);
}
