// マッチング：今日の提案（2026-12-04 作り直し）。1件＝1枚：Claude の評価 → 案件｜人材 → 判断
// 判断は ses.受付 に入れるだけ。「送る」は家PC（uketsuke.py）がシート更新のあと Gmail に下書きを作る（送信はしない）
import { el, val, msg, pill, body, q, fail, REASONS } from "../ui.js";
import { gmailLink, receivedText, aiPoints, matchOrder, skillSegments, matchSummary, detailHref, inboxByKey } from "../lib.js";

const JUDGES = ["未", "送る", "見送り"];
const MARK = { "○": ["ok", "送ってよい"], "△": ["warn", "確認が要る"], "×": ["ng", "合わない"] };
const JUDGE_KIND = { 送る: "ok", 下書き済: "ok", 送信済: "ok", 見送り: "ng" };
const VIEWS = [["all", "すべて"], ["todo", "未判断"], ["send", "送る・下書き済"], ["skip", "見送り"]];
const POLL_MS = 20000;            // 反映待ち・下書き作成中のあいだ、この間隔で状態だけ読み直す
let view = "all", timer = null;

export async function render(box, ctx) {
  clearTimeout(timer);
  const { sb, isCurrent } = ctx;
  box.replaceChildren(el("h2", {}, "マッチング：今日の提案"), msg("読み込み中…"));
  try {
    const picks = await q(sb.from("今日の提案").select("*").order("順番"));
    if (isCurrent && !isCurrent()) return;
    if (!picks.length) return box.replaceChildren(el("h2", {}, "マッチング：今日の提案"), msg("今日の提案はまだありません。朝の更新（7時〜）のあとに出ます"));
    const keys = picks.map((p) => p.キー);
    const aIds = [...new Set(picks.map((p) => p.案件メールID))], jIds = [...new Set(picks.map((p) => p.人材メールID))];
    const [an, jn, js, inbox] = await Promise.all([
      q(sb.from("案件").select("メールID,会社名,案件名,場所,スキル,単価,開始,リモート,条件,本文,受信日,受信日時").in("メールID", aIds)),
      q(sb.from("人材").select("メールID,会社名,区分,頭文字,年齢,最寄駅,スキル,単価,開始,条件,経歴書ファイル,本文,受信日,受信日時").in("メールID", jIds)),
      q(sb.from("判断").select("キー,AIの印,AIの理由,AIのチェック,AIの一致,AIの不一致").in("キー", keys)),
      readInbox(sb)]);
    if (isCurrent && !isCurrent()) return;
    const A = byId(an, "メールID"), J = byId(jn, "メールID"), JM = byId(js, "キー");
    const now = new Date();
    const cards = new Map();
    const list = el("div", { class: "mlist" });
    for (const p of matchOrder(picks, JM)) {
      const c = card(sb, p, A[p.案件メールID] || {}, J[p.人材メールID] || {}, JM[p.キー], now, () => poll(sb, cards, ctx));
      cards.set(p.キー, c);
      list.append(c.node);
    }
    const head = summary(picks, JM);
    const seg = el("div", { class: "seg" }, ...VIEWS.map(([v, name]) => el("button", {
      class: v === view ? "on" : "", onclick: (e) => { view = v; for (const b of seg.children) b.classList.toggle("on", b === e.currentTarget); filter(cards); } }, name)));
    box.replaceChildren(el("h2", {}, "マッチング：今日の提案"), head, seg, list);
    paint(cards, picks, inbox);
    filter(cards);
    schedule(sb, cards, ctx, inbox);
  } catch (e) { fail(box, e); }
}

const byId = (rows, k) => Object.fromEntries(rows.map((r) => [r[k], r]));
const readInbox = (sb) => q(sb.from("受付").select("id,日時,種類,中身,状態,結果").eq("種類", "判断").order("id", { ascending: false }).limit(60));

function summary(picks, JM) {
  const s = matchSummary(picks, JM);
  const n = (k) => s.judges[k] || 0;
  return el("div", { class: "card msum" },
    el("div", { class: "msum-row" },
      el("span", {}, el("b", { class: "num" }, String(picks.length)), " 件", el("span", { class: "sub" }, ` ${val(picks[0].日付).slice(5).replace("-", "/")}`)),
      el("span", { class: "msum-marks" }, "Claude ",
        ...["○", "△", "×"].map((m) => el("span", { class: "mk " + MARK[m][0] }, `${m}${s.marks[m]}`)),
        s.marks.未判定 ? el("span", { class: "mk" }, `未判定${s.marks.未判定}`) : null),
      el("span", { class: "msum-judges" }, `未判断 ${n("未")}`, el("span", { class: "gap" }), `送る ${n("送る") + n("下書き済") + n("送信済")}`,
        el("span", { class: "gap" }), `見送り ${n("見送り")}`)),
    el("div", { class: "sub" }, "「送る」で保存すると、家PCが1分ほどで Gmail に下書き（案件元あて・人材元あて）を作ります。送信は熊谷さんです。"));
}

function card(sb, p, a, j, judge, now, onSaved) {
  const ai = aiPoints(judge, p);
  const [mk, mkName] = MARK[ai.mark] || ["none", "Claude 未判定"];
  const state = el("span");
  const note = el("div", { class: "mnote" });

  const verdict = el("div", { class: "mverdict" },
    el("div", { class: "stamp " + mk, title: mkName, "aria-label": mkName }, ai.mark || "—"),
    el("div", { class: "mreason" },
      el("div", { class: "mreason-text" }, ai.reason || "Claude の評価はまだです（15分ごとに読みます）"),
      ai.why.length ? el("div", { class: "mwhy" }, el("span", { class: "sub" }, "選んだ理由"), ...ai.why.map((w) => el("span", { class: "chip" }, w))) : null),
    state);
  const points = ai.good.length || ai.bad.length ? el("div", { class: "mpoints" },
    el("div", { class: "pts good" }, el("div", { class: "pts-h" }, "一致した点"),
      ai.good.length ? el("ul", {}, ...ai.good.map((x) => el("li", {}, x))) : el("div", { class: "sub" }, "—")),
    el("div", { class: "pts bad" }, el("div", { class: "pts-h" }, "一致しない点・確認"),
      ai.bad.length ? el("ul", {}, ...ai.bad.map((x) => el("li", {}, x))) : el("div", { class: "sub" }, "なし"))) : null;

  const pair = el("div", { class: "mpair" },
    side("案件", "anken", a, p.案件メールID, p.一致スキル, now, [
      ["会社", val(a.会社名)], ["名前", a.案件名, true], ["単価", a.単価], ["開始", a.開始],
      ["場所", [a.場所, a.リモート ? `リモート：${a.リモート}` : ""].filter(Boolean).join("　")], ["年齢・条件", a.条件]]),
    side(`人材 ${val(j.区分)}`, "jinzai", j, p.人材メールID, p.一致スキル, now, [
      ["会社", val(j.会社名)], ["名前", j.頭文字, true], ["単価", j.単価], ["開始", j.開始], ["場所", j.最寄駅],
      ["年齢・条件", [j.年齢 ? `${j.年齢}歳` : "", val(j.条件)].filter(Boolean).join("　")]]));

  const judgeSel = el("select", { "aria-label": "判断" }, ...JUDGES.map((v) => el("option", { value: v, selected: v === p.判断 }, v)));
  if (!JUDGES.includes(p.判断 || "未")) judgeSel.prepend(el("option", { value: p.判断, selected: true }, p.判断));
  const reason = el("select", { "aria-label": "見送り理由" }, el("option", { value: "" }, "（見送り理由）"), ...REASONS.map((r) => el("option", { value: r }, r)));
  const memo = el("input", { type: "text", placeholder: "メモ（任意）", "aria-label": "メモ" });
  const out = el("span", { class: "sub" });
  const save = el("button", { class: "btn small", onclick: async () => {
    save.disabled = true;
    const v = reason.value && judgeSel.value === "未" ? "見送り" : judgeSel.value;
    const { error } = await sb.from("受付").insert({ 種類: "判断", 中身: { キー: p.キー, 判断: v, 理由: reason.value, メモ: memo.value } });
    save.disabled = false;
    out.textContent = error ? "保存できませんでした：" + error.message
      : v === "送る" ? "保存しました。1分ほどで Gmail に下書きができます" : "保存しました（家PCが1分ほどで反映）";
    if (!error) onSaved();
  } }, "保存");
  const act = el("div", { class: "mact" }, judgeSel, reason, memo, save, out);

  const node = el("article", { class: "card mcard" + (ai.mark === "×" ? " dim" : "") }, verdict, points, pair, note, act);
  return { node, state, note, p, set: (st) => { p.判断 = st; state.replaceChildren(pill(st || "未", JUDGE_KIND[st] || "")); } };
}

// 案件・人材の片側。名前を押すと DB の詳細ページへ
function side(label, page, r, id, matched, now, rows) {
  const recv = receivedText(r.受信日時, r.受信日, now);
  const dl = el("dl", { class: "fields" });
  for (const [k, v, link] of rows) {
    const text = val(v).trim();
    dl.append(el("dt", {}, k), el("dd", {}, link && text ? el("a", { class: "link strong", href: detailHref(page, id) }, text) : text || el("span", { class: "sub" }, "—")));
  }
  const segs = skillSegments(r.スキル, matched);
  dl.append(el("dt", {}, "スキル"), el("dd", { class: "skills" }, segs.length ? segs.map((s) => (s.hit ? el("mark", {}, s.t) : s.t)) : el("span", { class: "sub" }, "—")));
  const gm = gmailLink(id);
  const gLabel = page === "jinzai" && r.経歴書ファイル ? "経歴書・元のメールを Gmail で開く" : "元のメールを Gmail で開く";
  return el("section", { class: "side " + page },
    el("div", { class: "side-h" }, el("span", { class: "tag" }, label), recv ? el("span", { class: "sub" }, "仕入れ " + recv) : null),
    dl,
    el("div", { class: "side-f" }, gm ? el("a", { class: "link", href: gm, target: "_blank", rel: "noopener" }, gLabel) : null, body(r.本文)));
}

function filter(cards) {
  for (const c of cards.values()) {
    const st = c.p.判断 || "未";
    const show = view === "all" || (view === "todo" && st === "未") || (view === "send" && ["送る", "下書き済", "送信済"].includes(st)) || (view === "skip" && st === "見送り");
    c.node.classList.toggle("hide", !show);
  }
}

// 判断の札と、受付の結果（反映待ち・下書きの結果）
function paint(cards, picks, inbox) {
  const jx = Object.fromEntries(picks.map((p) => [p.キー, p.判断]));
  const ib = inboxByKey(inbox, ["判断"]);
  for (const [k, c] of cards) {
    c.set(jx[k] ?? c.p.判断);
    const r = ib.get(k);
    const fresh = r && Date.now() - new Date(r.日時) < 6 * 3600000;
    c.note.replaceChildren();
    c.note.className = "mnote";
    if (!fresh) continue;
    if (r.状態 === "未") { c.note.textContent = "反映待ち（家PCが1分ほどで反映します）"; c.note.classList.add("warn"); }
    else if (r.状態 === "要確認") { c.note.textContent = "要確認：" + val(r.結果); c.note.classList.add("ng"); }
    else if (drafting(r)) { c.note.textContent = "シートに反映しました。Gmail に下書きを作っています…"; c.note.classList.add("warn"); }
    else if ((r.中身 || {}).判断 === "送る") { c.note.textContent = val(r.結果).replace(/^.*?→\s*/, ""); c.note.classList.add(val(r.結果).includes("作りました") ? "ok" : "ng"); }
  }
}

const drafting = (r) => r.状態 === "反映済" && (r.中身 || {}).判断 === "送る" && !val(r.結果).includes("→") && Date.now() - new Date(r.日時) < 10 * 60000;
const waiting = (rows) => rows.some((r) => r.状態 === "未" || drafting(r));

function schedule(sb, cards, ctx, inbox) {
  clearTimeout(timer);
  if (waiting(inbox)) timer = setTimeout(() => poll(sb, cards, ctx), POLL_MS);
}

async function poll(sb, cards, ctx) {
  clearTimeout(timer);
  if (ctx.isCurrent && !ctx.isCurrent()) return;
  try {
    const [picks, inbox] = await Promise.all([q(sb.from("今日の提案").select("キー,判断")), readInbox(sb)]);
    if (ctx.isCurrent && !ctx.isCurrent()) return;
    paint(cards, picks, inbox);
    filter(cards);
    timer = setTimeout(() => poll(sb, cards, ctx), waiting(inbox) ? POLL_MS : POLL_MS * 3);
  } catch { timer = setTimeout(() => poll(sb, cards, ctx), POLL_MS * 3); }
}
