// 顧客リスト：会社の一覧（絞り込み・言語の札・並べ替え・CSV・ディストリビュータ用CSV）と、会社の詳細
// 詳細で直したもの（会社の情報・得意言語・担当者の直し／移す／外す／足す）は 受付（種類＝台帳）→ 家PC が台帳DBへ（シートは今のまま）
import { el, val, short, msg, pill, body, q, fail, likeSafe, daysAgo, ymd, companyPicker, inboxList, put } from "../ui.js";
import { todayStr, sinceText } from "../lib.js";
import { RANKS, STANCES, NONE, splitTags, countOpts, filterCompanies, sortCompanies, distRows, companyCsvRows, csvText,
  sjisEncode, tagSuggest, oddDomains } from "../kokyaku_lib.js";
import { VOCAB, IMPLIES } from "../vocab.js";

export async function render(box, { sb }, id) { return id ? detail(box, sb, id) : list(box, sb); }

const KEY = "kokyaku:list";
const TOP = 14;
const STALE = 60;                         // S・A で会っていないと赤くする日数（台帳画面と同じ）
const QUICK = ["Java", "C#", "VB", ".NET", "C", "C++", "PHP", "Python", "JavaScript", "TypeScript", "COBOL", "SQL",
  "Oracle", "AWS", "インフラ", "ネットワーク", "組込み", "車載", "制御", "テスト", "PM", "PMO"];
const CO_COLS = "会社キー,会社名,区分,ランク,スタンス,タグ,得意言語,最終接触日,取引状況,商流,得意な技術・業界,単価感,自社の担当営業,住所,備考";
const EDIT = [["ランク", "select"], ["スタンス", "select"], ["タグ", "text"], ["取引状況", "text"], ["商流", "text"], ["得意な技術・業界", "text"],
  ["単価感", "text"], ["自社の担当営業", "text"], ["住所", "text"], ["備考", "area"]];
const PERSON = ["氏名", "役職", "メール", "電話"];

const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } };
const keep = (v) => { try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 保存できなくても動く */ } };

// 1000行ずつ全部（Supabase は1回に1000行まで）
async function qAll(make) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    const rows = await q(make().range(i, i + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
function byCompany(people) {
  const m = new Map();
  for (const p of people) { if (!m.has(p.会社キー)) m.set(p.会社キー, []); m.get(p.会社キー).push(p); }
  return m;
}
const stamp = () => { const d = new Date(), z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}`; };
function download(name, data, type) {
  const a = el("a", { href: URL.createObjectURL(new Blob([data], { type })), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function lastText(r, now) {
  if (!r.最終接触日) return el("span", { class: "sub" }, "—");
  const s = sinceText(r.最終接触日, now);
  const days = Math.floor((now - new Date(r.最終接触日 + "T00:00:00")) / 86400000);
  const late = ["S", "A"].includes(r.ランク) && days >= STALE;
  return el("span", { class: late ? "late" : "" }, r.最終接触日.slice(5).replace("-", "/"), el("span", { class: "sub" }, `（${s.text === "今日" ? "今日" : s.text + "前"}）`));
}
const select = (label, value, opts, on) => {
  const s = el("select", { onchange: () => on(s.value) }, ...opts.map(([v, t]) => el("option", { value: v, selected: v === value }, t)));
  return el("label", { class: "fl" }, el("span", {}, label), s);
};

// ---------------- 一覧 ----------------
async function list(box, sb) {
  box.replaceChildren(el("h2", {}, "顧客リスト"), msg("読み込み中…"));
  let cos, people;
  try {
    [cos, people] = await Promise.all([
      qAll(() => sb.from("会社").select(CO_COLS).order("会社キー")),
      qAll(() => sb.from("担当者").select("会社キー,担当者キー,氏名,役職,メール,電話").order("id"))]);
  } catch (e) { return fail(box, e); }
  const pBy = byCompany(people);
  const f = load();                        // {kubun, ranks, stance, tag, lang, q, sort}
  const head = el("div", { class: "dbhead" });
  const filters = el("div", { class: "card dbf" });
  const langs = el("div", { class: "langs", role: "tablist", "aria-label": "得意言語" });
  const wrap = el("div", { class: "dbwrap" });
  const out = el("div");
  const inbox = inboxList(sb);
  let shown = [];

  function set(k, v) { if (v === "" && k !== "kubun") delete f[k]; else f[k] = v; keep(f); paint(); }

  function paintFilters() {
    const base = filterCompanies(cos, pBy, { kubun: f.kubun });
    const stances = [...new Set([...STANCES, ...base.map((r) => r.スタンス).filter(Boolean)])];
    const tags = countOpts(base, (r) => splitTags(r.タグ).filter((t) => t !== "不明"));
    const ranks = f.ranks || [];
    filters.replaceChildren(
      el("div", { class: "frow" },
        select("区分", f.kubun === undefined ? "顧客台帳" : f.kubun, [["顧客台帳", "顧客台帳"], ["メール取引先", "メールで来る取引先"], ["", "すべて"]], (v) => set("kubun", v)),
        select("スタンス", f.stance || "", [["", "すべて"], ...stances.map((s) => [s, s]), [NONE, NONE]], (v) => set("stance", v)),
        select("タグ", f.tag || "", [["", "すべて"], ...tags.map(([t, n]) => [t, `${t}（${n}）`])], (v) => set("tag", v)),
        select("並べ替え", f.sort || "rank", [["rank", "ランク→スタンス"], ["last", "最終接触日が新しい順"], ["name", "会社名順"]], (v) => set("sort", v)),
        el("label", { class: "fl grow" }, el("span", {}, "言葉"),
          el("input", { type: "search", value: f.q || "", placeholder: "会社名・担当者名・メール・備考", oninput: (e) => { f.q = e.target.value; keep(f); paintBody(); } })),
        el("button", { class: "btn light small", onclick: () => { for (const k of Object.keys(f)) if (k !== "sort") delete f[k]; keep(f); paint(); } }, "条件をクリア")),
      el("div", { class: "rkrow", role: "group", "aria-label": "ランク（選んだどれか）" }, el("span", { class: "sub" }, "ランク"),
        ...[...RANKS, NONE].map((r) => el("button", { class: "rk" + (ranks.includes(r) ? " on" : ""), "aria-pressed": String(ranks.includes(r)),
          onclick: () => { const n = ranks.includes(r) ? ranks.filter((x) => x !== r) : [...ranks, r]; set("ranks", n.length ? n : ""); } }, r === NONE ? "未設定" : r))));
  }

  function paintLangs(base) {
    const opts = countOpts(base, (r) => r.得意言語 || []);
    const top = opts.slice(0, TOP), rest = opts.slice(TOP);
    const tab = (v, text, n) => el("button", { role: "tab", "aria-selected": String((f.lang || "") === v), class: (f.lang || "") === v ? "on" : "",
      onclick: () => set("lang", v) }, text, el("span", { class: "n" }, n));
    put(langs, tab("", "すべて", base.length), ...top.map(([s, n]) => tab(s, s, n)),
      rest.length ? el("select", { class: rest.some(([s]) => s === f.lang) ? "on" : "", "aria-label": "ほかの言語", onchange: (e) => set("lang", e.target.value) },
        el("option", { value: "" }, `ほかの言語（${rest.length}）`), ...rest.map(([s, n]) => el("option", { value: s, selected: s === f.lang }, `${s}（${n}）`))) : null,
      opts.length ? null : el("span", { class: "sub", style: "padding:8px" }, "得意言語はまだ入っていません（詳細ページで入れられます）"));
  }

  function paintBody() {
    const base = filterCompanies(cos, pBy, { ...f, lang: "" });
    shown = sortCompanies(f.lang ? base.filter((r) => (r.得意言語 || []).includes(f.lang)) : base, f.sort || "rank");
    paintLangs(base);
    const total = filterCompanies(cos, pBy, { kubun: f.kubun }).length;
    head.replaceChildren(el("h2", {}, "顧客リスト"),
      el("span", { class: "sub" }, `${total}社中 `, el("b", { class: "cnt" }, String(shown.length)), "社"),
      el("span", { class: "acts-r" },
        el("button", { class: "btn light small", title: "今の絞り込み・並び順のまま（Excel で開けます）", onclick: () => {
          download(`顧客台帳_${stamp()}.csv`, "﻿" + csvText(companyCsvRows(shown, pBy)), "text/csv;charset=utf-8");
          out.replaceChildren(msg(`${shown.length}社を CSV に保存しました`, "ok"));
        } }, "この絞り込みでCSV"),
        el("button", { class: "btn light small", title: "e-mail・Name（〇〇様）・Occupation（会社名）。メールのある担当者だけ、同じアドレスは1回", onclick: () => {
          const rows = distRows(shown, pBy);
          download(`ディストリビュータ_${stamp()}.csv`, sjisEncode(csvText(rows)), "text/csv;charset=shift_jis");
          out.replaceChildren(msg(`${rows.length - 1}件のアドレスをディストリビュータ用CSV（Shift_JIS）に保存しました`, "ok"));
        } }, "ディストリビュータ用CSV")));
    const now = new Date();
    wrap.replaceChildren(shown.length ? el("table", { class: "db cotbl" },
      el("thead", {}, el("tr", {}, ...["会社名", "ランク", "スタンス", "得意言語", "タグ", "最終接触日", "取引状況", "担当者"].map((c) => el("th", {}, c)))),
      el("tbody", {}, ...shown.map((r) => el("tr", {},
        el("td", { class: "co" }, el("a", { class: "link strong", href: `#/kokyaku/${encodeURIComponent(r.会社キー)}` }, val(r.会社名)),
          r.区分 === "メール取引先" ? el("span", { class: "sub" }, " メール") : null),
        el("td", { class: "nw rkc" }, val(r.ランク)),
        el("td", { class: "nw" }, short(r.スタンス, 14)),
        el("td", { class: "sk" }, ...(r.得意言語 || []).map((x) => el("button", { class: "chip" + (x === f.lang ? " on" : ""), title: x + " で絞る", onclick: () => set("lang", x) }, x))),
        el("td", { class: "at" }, short(r.タグ, 30)),
        el("td", { class: "nw" }, lastText(r, now)),
        el("td", { class: "at" }, short(r.取引状況, 20)),
        el("td", { class: "nw num-c" }, `${(pBy.get(r.会社キー) || []).length}人`))))) : msg("この条件に合う会社はありません。条件を外してみてください"));
  }

  function paint() { paintFilters(); paintBody(); }
  box.replaceChildren(head, out, filters, langs, wrap,
    el("details", { class: "card" }, el("summary", {}, "最近の受付（画面から書いたもの）"), inbox.node));
  paint();
}

// ---------------- 受付（種類＝台帳）に入れて、家PC の反映を待つ ----------------
async function sendDaicho(sb, items, note, after) {
  const mark = Math.random().toString(36).slice(2, 10);
  const rows = items.map((c, i) => ({ 種類: "台帳", 中身: { ...c, 印: `${mark}:${i}` } }));
  note.className = "mnote warn";
  note.textContent = "受け付けています…";
  const { error } = await sb.from("受付").insert(rows);
  if (error) { note.className = "mnote ng"; note.textContent = "保存できませんでした：" + error.message; return; }
  note.textContent = "受け付けました。家PCが1分ほどで台帳DBに入れます（台帳シートは今のまま）";
  for (let i = 0; i < 40 && note.isConnected; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    try {
      const got = (await q(sb.from("受付").select("id,状態,結果,中身").eq("種類", "台帳").order("id", { ascending: false }).limit(40)))
        .filter((r) => String((r.中身 || {}).印 || "").startsWith(mark + ":"));
      if (got.length < rows.length || got.some((r) => r.状態 === "未")) continue;
      const ng = got.filter((r) => r.状態 !== "反映済");
      if (ng.length) { note.className = "mnote ng"; note.textContent = "直せませんでした：" + ng.map((r) => val(r.結果)).join("／"); return; }
      note.className = "mnote ok";
      note.textContent = "反映しました";
      if (after) setTimeout(after, 800);
      return;
    } catch { /* 次の回にもう一度 */ }
  }
  if (note.isConnected) note.textContent = "家PCの反映を待っています（家PCが止まっているかもしれません。あとで開き直してください）";
}

// ---------------- 詳細 ----------------
async function detail(box, sb, key, done) {
  const back = el("a", { class: "link", href: "#/kokyaku" }, "顧客リストの一覧へ");
  if (!done) box.replaceChildren(el("div", { class: "row" }, back), msg("読み込み中…"));   // 反映後の読み直しは、今の画面のまま差し替える（上に飛ばない）
  try {
    const rows = await q(sb.from("会社").select("*").eq("会社キー", key).limit(1));
    const c = rows[0];
    if (!c) return box.replaceChildren(el("div", { class: "row" }, back), msg("その会社は見つかりません（台帳の作り直しで会社名が変わったかもしれません）", "ng"));
    const name = c.会社名, editable = c.区分 === "顧客台帳";
    const since = daysAgo(90);
    const [ppl, rec, an, jn, sent] = await Promise.all([
      q(sb.from("担当者").select("担当者キー,氏名,役職,メール,電話,元の場所").eq("会社キー", key).order("id")),
      q(sb.from("やりとり").select("日付,種類,話した内容,出てきた案件,出てきた人材,次にやること,担当者キー").eq("会社キー", key).order("日付", { ascending: false }).limit(20)),
      q(sb.from("案件").select("受信日,案件名,場所,スキル,単価,本文").eq("会社キー", key).gte("受信日", since).order("受信日", { ascending: false }).limit(10)),
      q(sb.from("人材").select("受信日,頭文字,年齢,最寄駅,スキル,単価,本文").eq("会社キー", key).gte("受信日", since).order("受信日", { ascending: false }).limit(10)),
      q(sb.from("提案台帳").select("送信日時,種別,件名,反応,返信要旨").ilike("宛先会社", `%${likeSafe(name).slice(0, 12)}%`).order("送信日時", { ascending: false }).limit(15))]);
    const reload = () => { if (box.isConnected) detail(box, sb, key, "反映しました（台帳DBの今の中身を出しています。台帳シートは今のまま）"); };
    const inbox = inboxList(sb);
    put(box, 
      el("div", { class: "row" }, back),
      done ? el("div", { class: "toast", role: "status" }, done) : null,
      el("article", { class: "card" },
        el("div", { class: "side-h" }, el("span", {}, el("span", { class: "tag" }, c.区分 === "顧客台帳" ? "顧客台帳" : "メールで来る取引先"), " ",
          c.ランク ? pill("ランク " + c.ランク, ["S", "A"].includes(c.ランク) ? "warn" : "") : null, c.スタンス ? pill(c.スタンス) : null),
        el("span", { class: "sub" }, "最終接触 ", lastText(c, new Date()))),
        el("h2", { class: "dtitle" }, name),
        langEditor(sb, c, editable, reload)),
      editable ? null : msg("台帳にない会社（メールで来る取引先）なので、ここでは直せません。直すときは台帳シートに会社を足してください"),
      infoCard(sb, c, editable, reload),
      peopleCard(sb, c, ppl, editable, reload),
      el("section", { class: "card" }, el("h3", {}, "やりとり（新しい順）"),
        rec.length ? el("div", { class: "list" }, ...rec.map((r) => el("div", {}, el("b", {}, val(r.日付)), " ", pill(val(r.種類) || "記録"),
          el("div", {}, val(r.話した内容)), r.次にやること ? el("div", { class: "sub" }, "次：" + r.次にやること) : null))) : el("p", { class: "sub" }, "記録なし")),
      el("section", { class: "card" }, el("h3", {}, `送った提案・配信（${sent.length}）`),
        el("div", { class: "list" }, ...sent.map((s) => el("div", {}, el("span", { class: "sub" }, val(s.送信日時).slice(0, 10)), " ", pill(val(s.種別)),
          pill(val(s.反応), s.反応 === "面談調整" || s.反応 === "決定" ? "ok" : s.反応 === "見送り" ? "ng" : ""), " ", short(s.件名, 50),
          s.返信要旨 ? el("div", { class: "sub" }, short(s.返信要旨, 120)) : null)))),
      el("div", { class: "two" },
        el("section", { class: "card" }, el("h3", {}, `90日の案件メール ${an.length}件`), el("div", { class: "list" }, ...an.map((r) =>
          el("div", {}, el("span", { class: "sub" }, val(r.受信日)), " ", short(r.案件名, 40), el("div", { class: "sub" }, short(r.スキル, 60)), body(r.本文))))),
        el("section", { class: "card" }, el("h3", {}, `90日の人材メール ${jn.length}件`), el("div", { class: "list" }, ...jn.map((r) =>
          el("div", {}, el("span", { class: "sub" }, val(r.受信日)), ` ${val(r.頭文字)} ${r.年齢 ? r.年齢 + "歳" : ""} ${val(r.最寄駅)}`,
            el("div", { class: "sub" }, short(r.スキル, 60)), body(r.本文)))))),
      editable ? await memoForm(sb, inbox.reload, c) : null,
      el("details", { class: "card" }, el("summary", {}, "最近の受付（画面から書いたもの）"), inbox.node));
    if (done) setTimeout(() => { const t = box.querySelector(".toast"); if (t) t.remove(); }, 6000);
  } catch (e) { fail(box, e); }
}

// 得意言語：タグ。よく使う言語のボタン＋打つと候補（java→Java、js→JavaScript）
function langEditor(sb, c, editable, reload) {
  const orig = c.得意言語 || [];
  let tags = [...orig];
  const chips = el("div", { class: "tagbox" });
  const sugg = el("div", { class: "sugg" });
  const note = el("div", { class: "mnote" });
  const input = el("input", { type: "text", placeholder: "言語を打つ（例：java、js、組込）→ Enter", "aria-label": "得意言語を足す" });
  const save = el("button", { class: "btn small", disabled: true, onclick: () => {
    save.disabled = true;
    sendDaicho(sb, [{ 操作: "会社編集", 会社キー: c.会社キー, 列: "得意言語", 値: tags, 元: orig.join(", ") }], note, reload);
  } }, "得意言語を保存");
  const quick = el("div", { class: "quick" });
  const changed = () => tags.join("|") !== orig.join("|");
  function add(t) { if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) tags.push(t); input.value = ""; paint(); input.focus(); }
  function paint() {
    put(chips, ...tags.map((t) => el("span", { class: "tagc" }, t, editable ? el("button", { "aria-label": t + " を外す", onclick: () => { tags = tags.filter((x) => x !== t); paint(); } }, "×") : null)),
      tags.length ? null : el("span", { class: "sub" }, "まだ入っていません"));
    const s = tagSuggest(input.value, VOCAB, IMPLIES, tags);
    const typed = input.value.trim();
    put(sugg, ...s.map((n) => el("button", { class: "chip", onclick: () => add(n) }, n)),
      typed && !s.some((n) => n.toLowerCase() === typed.toLowerCase()) ? el("button", { class: "chip new", onclick: () => add(typed) }, `「${typed}」を新しく足す`) : null);
    quick.replaceChildren(el("span", { class: "sub" }, "よく使う："), ...QUICK.filter((n) => !tags.includes(n)).map((n) => el("button", { class: "chip", onclick: () => add(n) }, n)));
    save.disabled = !changed();
  }
  input.addEventListener("input", paint);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); const s = tagSuggest(input.value, VOCAB, IMPLIES, tags); if (s[0]) add(s[0]); }
  });
  paint();
  return el("div", { class: "langed" }, el("div", { class: "side-h" }, el("span", { class: "tag" }, "得意言語"),
    c.得意な技術・業界 ? el("span", { class: "sub" }, "台帳の文：" + short(c.得意な技術・業界, 60)) : null),
  chips, editable ? el("div", {}, el("div", { class: "row" }, el("div", { style: "flex:1;min-width:200px" }, input), save), sugg, quick, note) : null);
}

// 会社の情報：見る ⇄ 直す（変えた項目だけ送る）
function infoCard(sb, c, editable, reload) {
  const card = el("section", { class: "card" });
  const keys = ["ランク", "スタンス", "タグ", "取引状況", "商流", "得意な技術・業界", "単価感", "自社の担当営業", "住所", "備考"];
  function view() {
    const dl = el("dl", { class: "fields wide" });
    for (const k of keys) { const v = val(c[k]).trim(); if (v) dl.append(el("dt", {}, k), el("dd", {}, v)); }
    put(card, el("div", { class: "side-h" }, el("h3", { style: "margin:0" }, "会社の情報"),
      editable ? el("button", { class: "btn light small", onclick: edit }, "直す") : null), dl.children.length ? dl : el("p", { class: "sub" }, "まだ入っていません"),
    c.元の場所 ? el("p", { class: "sub" }, "元：" + c.元の場所) : null);
  }
  function edit() {
    const ins = {};
    const note = el("div", { class: "mnote" });
    const grid = el("div", { class: "editgrid" }, ...EDIT.map(([k, kind]) => {
      const cur = val(c[k]);
      const opts = k === "ランク" ? ["", ...RANKS] : [...new Set(["", ...STANCES, cur])];
      ins[k] = kind === "select" ? el("select", {}, ...opts.map((o) => el("option", { value: o, selected: o === cur }, o || "（なし）")))
        : kind === "area" ? el("textarea", {}, cur) : el("input", { type: "text", value: cur });
      return el("label", { class: kind === "area" ? "wide" : "" }, k, ins[k]);
    }));
    const save = el("button", { class: "btn", onclick: () => {
      const items = EDIT.map(([k]) => k).filter((k) => ins[k].value.trim() !== val(c[k]).trim())
        .map((k) => ({ 操作: "会社編集", 会社キー: c.会社キー, 列: k, 値: ins[k].value.trim(), 元: val(c[k]) }));
      if (!items.length) { note.className = "mnote"; note.textContent = "変わったところはありません"; return; }
      save.disabled = true;
      sendDaicho(sb, items, note, reload);
    } }, "保存");
    card.replaceChildren(el("h3", {}, "会社の情報を直す"), grid,
      el("div", { class: "mact" }, save, el("button", { class: "btn light", onclick: view }, "やめる"),
        el("span", { class: "sub" }, "台帳DBだけ直します（台帳シートは今のまま）")), note);
  }
  view();
  return card;
}

// 担当者：直す・別の会社へ移す・外す・足す。ドメインが仲間と違う人には目印
function peopleCard(sb, c, ppl, editable, reload) {
  const odd = oddDomains(ppl);
  const card = el("section", { class: "card" }, el("h3", {}, `担当者 ${ppl.length}人`));
  const listBox = el("div", { class: "list" });
  for (const p of ppl) listBox.append(personRow(sb, c, p, odd.has(p.担当者キー), editable, reload));
  if (!ppl.length) listBox.append(el("div", { class: "sub" }, "まだいません"));
  card.append(listBox);
  if (editable) {
    const note = el("div", { class: "mnote" });
    const ins = Object.fromEntries(PERSON.map((k) => [k, el("input", { type: k === "メール" ? "email" : "text" })]));
    card.append(el("details", {}, el("summary", {}, "＋ 担当者を足す"),
      el("div", { class: "editgrid" }, ...PERSON.map((k) => el("label", {}, k, ins[k]))),
      el("div", { class: "mact" }, el("button", { class: "btn", onclick: (e) => {
        const v = Object.fromEntries(PERSON.map((k) => [k, ins[k].value.trim()]));
        if (!Object.values(v).some(Boolean)) { note.className = "mnote ng"; note.textContent = "何も入っていません"; return; }
        e.currentTarget.disabled = true;
        sendDaicho(sb, [{ 操作: "担当者追加", 会社キー: c.会社キー, 値: v }], note, reload);
      } }, "担当者を足す")), note));
  }
  return card;
}

function personRow(sb, c, p, isOdd, editable, reload) {
  const row = el("div", { class: "prow" });
  const note = el("div", { class: "mnote" });
  const who = val(p.氏名) || "（名前なし）";
  function view() {
    row.className = "prow";
    put(row, 
      el("div", { class: "pmain" }, el("b", {}, who), p.役職 ? el("span", { class: "sub" }, " " + p.役職) : null,
        el("div", { class: "sub" }, [p.メール, p.電話].filter(Boolean).join("　")),
        isOdd ? el("div", { class: "odd" }, "メールのドメインがほかの担当者と違います（違う会社の人かもしれません）") : null),
      editable ? el("div", { class: "pact" },
        el("button", { class: "btn light small", onclick: edit }, "直す"),
        el("button", { class: "btn light small", onclick: move }, "別の会社へ移す"),
        el("button", { class: "btn light small danger", onclick: () => {
          if (!confirm(`${who} さんを「${c.会社名}」の担当者から外しますか？\n（この人のやりとりの記録は会社に残ります。台帳シートは今のまま）`)) return;
          sendDaicho(sb, [{ 操作: "担当者削除", 会社キー: c.会社キー, 担当者キー: p.担当者キー }], note, reload);
        } }, "外す")) : null,
      note);
  }
  function edit() {
    const ins = Object.fromEntries(PERSON.map((k) => [k, el("input", { type: "text", value: val(p[k]) })]));
    row.className = "prow open";
    row.replaceChildren(el("div", { class: "editgrid" }, ...PERSON.map((k) => el("label", {}, k, ins[k]))),
      el("div", { class: "mact" }, el("button", { class: "btn", onclick: (e) => {
        const items = PERSON.filter((k) => ins[k].value.trim() !== val(p[k]).trim())
          .map((k) => ({ 操作: "担当者編集", 会社キー: c.会社キー, 担当者キー: p.担当者キー, 列: k, 値: ins[k].value.trim(), 元: val(p[k]) }));
        if (!items.length) return view();
        e.currentTarget.disabled = true;
        sendDaicho(sb, items, note, reload);
      } }, "保存"), el("button", { class: "btn light", onclick: view }, "やめる")), note);
  }
  async function move() {
    const go = el("div");
    const picker = await companyPicker(sb, (t) => {
      if (t.会社キー === c.会社キー) return go.replaceChildren(msg("同じ会社です。移す先の会社を選んでください", "ng"));
      if (t.区分 !== "顧客台帳") return go.replaceChildren(msg("台帳にある会社を選んでください（メールで来る取引先には移せません）", "ng"));
      go.replaceChildren(el("button", { class: "btn", onclick: (e) => {
        e.currentTarget.disabled = true;
        sendDaicho(sb, [{ 操作: "担当者移動", 会社キー: c.会社キー, 担当者キー: p.担当者キー, 先の会社キー: t.会社キー, 先の会社名: t.会社名 }], note, reload);
      } }, `${who} さんを「${t.会社名}」へ移す`));
    }, "移す先の会社名（一部でOK）→ 候補から選ぶ");
    row.className = "prow open";
    row.replaceChildren(el("div", {}, el("b", {}, who), el("span", { class: "sub" }, `（${[p.メール, p.電話].filter(Boolean).join("　")}）を別の会社へ移す`)),
      picker, go, el("div", { class: "mact" }, el("button", { class: "btn light", onclick: view }, "やめる"),
        el("span", { class: "sub" }, "この人のやりとりの記録も一緒に移します")), note);
  }
  view();
  return row;
}

// 打ち合わせメモ → 受付 → 家PC（uketsuke.py）が台帳シートへ（今までどおり）
async function memoForm(sb, reloadInbox, company) {
  const day = el("input", { type: "date", value: todayStr() });
  const memo = el("textarea", { placeholder: "話したこと（そのまま台帳のメモに日付つきで足されます）" });
  const nxtDay = el("input", { type: "date" });
  const nxtText = el("input", { type: "text", placeholder: "次にやること（例：人材リストを送る）" });
  const out = el("div");
  const save = el("button", { class: "btn", onclick: async () => {
    let nxt = "";
    if (nxtText.value.trim()) {
      if (!nxtDay.value) return out.replaceChildren(msg("次にやることの期日を入れてください", "ng"));
      const d = new Date(nxtDay.value);
      nxt = `${d.getMonth() + 1}/${d.getDate()} ${nxtText.value.trim()}`;
    }
    if (!memo.value.trim() && !nxt) return out.replaceChildren(msg("メモか次にやることを入れてください", "ng"));
    const 中身 = { 会社名: company.会社名, 面談日: day.value ? ymd(new Date(day.value)) : "", メモ: memo.value.trim(), 次回アクション: nxt };
    save.disabled = true;
    const { error } = await sb.from("受付").insert({ 種類: "メモ", 中身 });
    save.disabled = false;
    if (error) return out.replaceChildren(msg("保存できませんでした：" + error.message, "ng"));
    out.replaceChildren(msg("受け付けました。家PCが2分ほどで台帳シートに書きます。", "ok"));
    memo.value = ""; nxtText.value = ""; nxtDay.value = ""; reloadInbox();
  } }, "台帳に書く");
  return el("section", { class: "card" }, el("h3", {}, "打ち合わせメモ → 顧客台帳（シート）"),
    el("label", {}, "会った日（面談日）"), day, el("label", {}, "メモ"), memo,
    el("label", {}, "次にやること（期日と内容）"), el("div", { class: "row" }, nxtDay, el("div", { style: "flex:1;min-width:200px" }, nxtText)),
    el("div", { style: "margin-top:10px" }, save), out);
}
