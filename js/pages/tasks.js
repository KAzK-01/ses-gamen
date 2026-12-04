// タスク一覧（2026-12-04 作り直し）：🔴返信・依頼 → ✅ルーティン → 📌約束・フォロー → 📞電話・SMS
// ボタン・プルダウンは ses.受付 に入れるだけ（送信・電話・SMS はしない）。家PC（uketsuke.py）が30秒ごとに台帳・タスクへ反映する
import { el, val, short, msg, pill, q, fail } from "../ui.js";
import {
  TASK_STATES, stateLabel, SHOWN, sectionOf, sinceText, todayRoutines, routineCount, streak,
  inboxByKey, inboxKey, sortSection, todoCount, telLinks, todayStr, addDays,
} from "../lib.js";

const SECTIONS = [
  ["reply", "🔴 返信・依頼", "お客様・エンジニアさんへの返事。いちばん優先", "返信・依頼はありません"],
  ["routine", "✅ ルーティン", "今日のやりきり。✓は家PCが自動で付けます（手でも付けられます）", ""],
  ["promise", "📌 約束・フォロー", "次回アクション・返事のない提案・会う時期・月末TEL", "約束・フォローはありません"],
  ["call", "📞 電話・SMS", "提案のあとの追いかけ", "電話・SMSはありません"],
];
const REFRESH_MS = 40000;          // 反映待ちがあるとき、この間隔で読み直す
const openDetails = new Set();     // 読み直しても「内容を見る」を開いたままに
let timer = null;

export async function render(box, ctx) {
  clearTimeout(timer);
  const { sb, isCurrent } = ctx;
  if (!box.firstChild) box.replaceChildren(el("h2", {}, "タスク一覧"), msg("読み込み中…"));
  try {
    const [tasks, routines, inbox] = await Promise.all([
      q(sb.from("タスク").select("タスクキー,種類,内容,相手,期日,優先,状態,詳細,更新元,更新日時").limit(1000)),
      q(sb.from("ルーティン").select("期間,項目,名前,区分,自動,状態,進み,目標,更新元").order("期間", { ascending: false }).limit(400)),
      q(sb.from("受付").select("id,種類,中身,状態,結果").order("id", { ascending: false }).limit(40)),
    ]);
    if (isCurrent && !isCurrent()) return;
    const now = new Date(), today = todayStr(now);
    const env = { ...ctx, now, today, inbox: inboxByKey(inbox), reload: () => render(box, ctx) };
    const shown = tasks.filter((t) => sectionOf(t) && SHOWN.has(t.状態));
    const rts = todayRoutines(routines, today);
    const cnt = routineCount(rts), st = streak(routines, today);

    const head = el("div", { class: "card summary" },
      el("div", {}, el("span", { class: "num" }, String(todoCount(tasks, today))), " 件 今日やること"),
      el("div", {}, "ルーティン ", el("b", {}, `${cnt.done}/${cnt.total}`), " ✓", st ? el("span", { class: "sub" }, `（連続 ${st} 日）`) : null),
      el("div", { class: "sub", style: "flex-basis:100%" }, "ボタン・状態は家PCが反映します（1分ほど。6〜24時）。送信・電話・SMS は熊谷さんが行います。"));

    const parts = SECTIONS.map(([sec, title, note, empty]) => {
      if (sec === "routine") return routineSection(rts, cnt, st, env, title, note);
      const rows = sortSection(shown.filter((t) => sectionOf(t) === sec), sec);
      const card = sec === "reply" ? replyCard : sec === "call" ? callCard : promiseCard;
      return el("div", { class: `card sec ${sec}` },
        el("h3", {}, title, el("span", { class: "sub" }, `${rows.length}件`)),
        el("div", { class: "sub" }, note),
        rows.length ? el("div", {}, ...rows.map((t) => card(t, env))) : msg(empty));
    });
    box.replaceChildren(el("h2", {}, "タスク一覧"), head, ...parts, closedList(tasks, env));

    const waiting = [...env.inbox.values()].some((r) => r.状態 === "未");
    if (waiting) timer = setTimeout(() => { if (!isCurrent || isCurrent()) render(box, ctx); }, REFRESH_MS);
  } catch (e) { fail(box, e); }
}

// ---------- 受付に入れる ----------
async function send(env, 種類, 中身, out) {
  out.textContent = "送っています…";
  const { error } = await env.sb.from("受付").insert({ 種類, 中身 });
  if (error) { out.textContent = "受け付けられませんでした：" + error.message; out.className = "late"; return; }
  out.textContent = "受け付けました（家PCが1分ほどで反映）";
  out.className = "pend";
  clearTimeout(timer);
  timer = setTimeout(() => env.reload(), REFRESH_MS);
}

// 反映待ち・反映できなかった（要確認）の表示
function inboxNote(env, key) {
  const r = env.inbox.get(key);
  const out = el("span", { class: "sub" });
  if (r && r.状態 === "未") { out.textContent = "反映待ち…"; out.className = "pend"; }
  if (r && r.状態 === "要確認") { out.textContent = "家PCで反映できませんでした：" + val(r.結果); out.className = "late"; }
  return out;
}

function stateSelect(t, env, out) {
  const s = el("select", { "aria-label": "状態" }, ...TASK_STATES.map(([v, name]) => el("option", { value: v, selected: v === t.状態 }, name)));
  s.addEventListener("change", () => send(env, "状態", { キー: t.タスクキー, 状態: s.value }, out));
  return s;
}

function details(key, label, ...kids) {
  const d = el("details", { open: openDetails.has(key) }, el("summary", {}, label), ...kids);
  d.addEventListener("toggle", () => (d.open ? openDetails.add(key) : openDetails.delete(key)));
  return d;
}

const statePill = (t) => (t.状態 === "未着手" ? null : pill(stateLabel(t.状態), t.状態 === "進行中" ? "warn" : ""));

// ---------- 🔴 返信・依頼 ----------
function replyCard(t, env) {
  const d = t.詳細 || {};
  const since = sinceText(d.届いた, env.now);
  const out = inboxNote(env, t.タスクキー);
  const pending = env.inbox.get(t.タスクキー)?.状態 === "未";
  const drafted = d.下書き === "下書き済";
  const draft = el("button", { class: "btn small", disabled: pending, onclick: () => { draft.disabled = true; send(env, "下書き", { キー: t.タスクキー }, out); } },
    drafted ? "もう一度 下書きを頼む" : "Claudeに下書きを頼む");
  const reac = d.反応 === "面談調整" || d.反応 === "決定" ? "ok" : d.反応 === "見送り" ? "" : "warn";
  return el("div", { class: "task" + (t.状態 === "待ち" ? " wait" : "") },
    el("div", { class: "row" }, el("b", {}, val(t.相手) || "（相手不明）"),
      d.反応 ? pill(d.反応, reac) : null, d.通目 > 1 ? pill(`${d.通目}通目`) : null, statePill(t),
      since.text ? el("span", { class: since.late ? "late" : "sub" }, `届いて ${since.text}`) : null),
    el("div", { class: "sum" }, val(d.まとめ) || val(t.内容)),
    d.注意 ? el("div", { class: "note ng" }, "⚠ " + d.注意) : null,
    d.次 ? el("div", { class: "note acc" }, "→ " + d.次) : null,
    d.内容 ? details(t.タスクキー, "内容を見る", d.件名 ? el("div", { class: "sub" }, "件名：" + d.件名) : null, el("pre", {}, val(d.内容))) : null,
    el("div", { class: "acts" }, draft, stateSelect(t, env, out), drafted ? pill("Gmailに下書きあり", "ok") : null, out));
}

// ---------- 📌 約束・フォロー ----------
function promiseCard(t, env) {
  const d = t.詳細 || {};
  const out = inboxNote(env, t.タスクキー);
  const late = t.期日 && t.期日 < env.today;
  const due = t.期日 ? `${+t.期日.slice(5, 7)}/${+t.期日.slice(8, 10)}` : "期日なし";
  const isFollow = t.タスクキー.startsWith("フォロー:");
  const pending = env.inbox.get(t.タスクキー)?.状態 === "未";
  const draft = isFollow ? el("button", { class: "btn small light", disabled: pending,
    onclick: () => { draft.disabled = true; send(env, "下書き", { キー: t.タスクキー }, out); } },
  d.下書き === "下書き済" ? "もう一度 フォローの下書き" : "フォローの下書き") : null;
  const link = t.タスクキー.startsWith("受付:") ? el("a", { class: "link", onclick: () => env.go("kokyaku") }, " → 最近の受付を見る") : null;
  return el("div", { class: "task" + (t.状態 === "待ち" ? " wait" : "") },
    el("div", { class: "row" }, el("span", { class: late ? "late" : "sub", style: "min-width:4em" }, due),
      pill(val(t.種類)), statePill(t), t.相手 ? el("b", {}, val(t.相手)) : null),
    el("div", { class: "sum" }, val(t.内容), link),
    isFollow && d.送信日 ? el("div", { class: "sub" }, `送った日 ${d.送信日}`) : null,
    el("div", { class: "acts" }, draft, stateSelect(t, env, out), d.下書き === "下書き済" ? pill("Gmailに下書きあり", "ok") : null, out));
}

// ---------- 📞 電話・SMS ----------
function callCard(t, env) {
  const d = t.詳細 || {};
  const out = inboxNote(env, t.タスクキー);
  const tel = telLinks(d.電話番号);
  const pre = el("pre", {}, val(d.SMS));
  const copy = el("button", { class: "btn small light", onclick: async () => {
    try { await navigator.clipboard.writeText(val(d.SMS)); copy.textContent = "コピーしました"; } catch {
      const r = document.createRange(); r.selectNodeContents(pre);
      getSelection().removeAllRanges(); getSelection().addRange(r); copy.textContent = "選びました（長押しでコピー）";
    }
  } }, "SMSの文をコピー");
  const tap = (label, 中身) => el("button", { class: "btn small light", onclick: () => send(env, "電話", { キー: t.タスクキー, ...中身 }, out) }, label);
  return el("div", { class: "task" + (t.状態 === "待ち" ? " wait" : "") },
    el("div", { class: "row" }, el("b", {}, val(t.相手) || "（相手不明）"), statePill(t),
      el("span", { class: "sub" }, val(d.状況))),
    el("div", { class: "sum" }, "提案：" + short(d.対象 || d.件名 || t.内容, 60)),
    el("div", { class: "acts" }, ...(tel.length ? tel.map((x) => el("a", { class: "tel", href: x.href }, "📞 " + x.label))
      : [el("span", { class: "sub" }, "電話番号が見つかりません（相手のメール署名に無い）")])),
    d.SMS ? details(t.タスクキー, "SMSの文（出なかったら）", pre, el("div", { class: "acts" }, copy)) : null,
    el("div", { class: "acts" }, tap("出た", { 電話: "出た" }), tap("出ない", { 電話: "出ない" }),
      tap("SMS送った", { 電話: "出ない", SMS: "送った" }), tap("不要", { 電話: "不要", SMS: "不要" }), stateSelect(t, env, out), out));
}

// ---------- ✅ ルーティン ----------
function routineSection(rts, cnt, st, env, title, note) {
  const rows = rts.filter((r) => r.状態 !== "不要");
  return el("div", { class: "card sec routine" },
    el("h3", {}, title, el("span", { class: "sub" }, `${cnt.done}/${cnt.total} ✓${st ? `・連続 ${st} 日` : ""}`)),
    el("div", { class: "sub" }, note),
    rows.length ? el("div", {}, ...rows.map((r) => routineRow(r, env)))
      : msg("今日のルーティンはまだありません（家PCの朝の更新のあとに出ます。休日は毎日の分がありません）"));
}

function routineRow(r, env) {
  const key = inboxKey({ 種類: "ルーティン", 中身: r });
  const out = inboxNote(env, key);
  const done = r.状態 === "済";
  const kind = r.区分 === "毎日" ? null : pill(r.区分 === "毎週" ? "今週" : "月末");
  const chk = el("button", { class: "chk" + (done ? " on" : ""), "aria-pressed": done ? "true" : "false", "aria-label": `${r.名前} を${done ? "未" : "✓"}にする`,
    onclick: () => { chk.classList.toggle("on"); send(env, "ルーティン", { 期間: r.期間, 項目: r.項目, 状態: done ? "未" : "済" }, out); } }, "✓");
  return el("div", { class: "rt" + (done ? " done" : "") }, chk,
    el("div", { style: "flex:1;min-width:0" },
      el("div", {}, val(r.名前), " ", kind, r.自動 ? null : pill("手で")),
      el("div", { class: "sub" }, val(r.進み), " ", out)));
}

// ---------- 最近 対応済み・削除したもの（開き直せる） ----------
function closedList(tasks, env) {
  const from = addDays(env.today, -7);
  const rows = tasks.filter((t) => sectionOf(t) && !SHOWN.has(t.状態) && String(t.更新日時 || "").slice(0, 10) >= from)
    .sort((a, b) => String(b.更新日時).localeCompare(String(a.更新日時)));
  if (!rows.length) return null;
  return el("div", { class: "card" }, details("closed", `最近 対応済み・削除したもの（${rows.length}件）。間違えたらここで戻せます`,
    ...rows.map((t) => {
      const out = inboxNote(env, t.タスクキー);
      return el("div", { class: "task" }, el("div", { class: "row" }, pill(val(t.種類)), t.相手 ? el("b", {}, val(t.相手)) : null,
        el("span", { style: "flex:1;min-width:10em" }, short(t.内容, 60)), stateSelect(t, env, out), out));
    })));
}
