// 画面の入口：ログイン・左メニュー・ページ切替・家PCの状態
import { PAGES, parseRoute, pcStatus } from "./lib.js";
import { el, msg } from "./ui.js";
import * as dashboard from "./pages/dashboard.js";
import * as tasks from "./pages/tasks.js";
import * as matching from "./pages/matching.js";
import * as anken from "./pages/anken.js";
import * as jinzai from "./pages/jinzai.js";
import * as kokyaku from "./pages/kokyaku.js";
import * as shuinyu from "./pages/shuinyu.js";

const SB_URL = "https://ocranlodkrlzkktafymp.supabase.co";
const SB_KEY = "sb_publishable_5oR20kOICf4SmpgaoLxodg_eZQlXv9d";
const ALLOW_SIGNUP = false;  // 本人の初回ログインは済み（2026-12-03）。Supabase 側でも新規登録はオフ
const RENDER = { dashboard, tasks, matching, anken, jinzai, kokyaku, shuinyu };

const sb = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: "implicit" } });
const $main = document.getElementById("main");
const $side = document.getElementById("side");
const $menu = document.getElementById("menu");
const $pc = document.getElementById("pc");
let me = null;

function setChrome(on) {
  document.body.classList.toggle("in", on);
  document.getElementById("logout").classList.toggle("hide", !on);
  $menu.classList.toggle("hide", !on);
  $pc.classList.toggle("hide", !on);
}

// ---------- ログイン ----------
function showLogin(note) {
  setChrome(false);
  const email = el("input", { type: "email", placeholder: "メールアドレス", autocomplete: "email" });
  const out = el("div");
  const btn = el("button", { class: "btn", onclick: async () => {
    if (!email.value.trim()) return;
    btn.disabled = true;
    const { error } = await sb.auth.signInWithOtp({ email: email.value.trim(),
      options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: ALLOW_SIGNUP } });
    btn.disabled = false;
    out.replaceChildren(error ? msg("送れませんでした：" + error.message, "ng")
                              : msg("ログイン用のリンクをメールで送りました。このブラウザでメールのリンクを開いてください。", "ok"));
  } }, "ログインリンクを送る");
  $main.replaceChildren(el("div", { class: "card" }, el("h2", {}, "ログイン"),
    note ? msg(note, "ng") : null,
    el("p", { class: "sub" }, "登録したメールアドレスにログイン用のリンクが届きます。"),
    email, el("div", { style: "margin-top:10px" }, btn), out));
}

// ---------- 左メニュー ----------
const links = PAGES.map(([id, name]) => el("a", { href: `#/${id}`, "data-p": id }, name));
$side.replaceChildren(...links);
$menu.onclick = () => document.body.classList.toggle("open");
$side.onclick = (e) => { if (e.target.closest("a")) document.body.classList.remove("open"); };

function go(page, id) { location.hash = id ? `#/${page}/${encodeURIComponent(id)}` : `#/${page}`; }

let seq = 0;
async function route() {
  if (!me) return;
  const { page, id } = parseRoute(location.hash);
  for (const a of links) a.classList.toggle("on", a.dataset.p === page);
  const n = ++seq;
  const box = el("div");
  $main.replaceChildren(box);
  try {
    await RENDER[page].render(box, { sb, me, go, isCurrent: () => n === seq }, id);
  } catch (e) {
    box.replaceChildren(msg("表示できませんでした：" + (e.message || e), "ng"));
  }
  refreshPc();
}

async function refreshPc() {
  const { data } = await sb.from("写しの記録").select("日時").order("id", { ascending: false }).limit(1);
  const s = pcStatus(data && data[0] ? data[0]["日時"] : null, new Date());
  $pc.textContent = s.text;
  $pc.className = s.ok ? "pc" : "pc ng";
}

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showLogin();
  // 本人として許可されているか（許可前は何も読めない）
  const { data, error } = await sb.from("会社").select("会社キー").limit(1);
  if (error || !data || !data.length) {
    return showLogin(`このアカウントはまだ許可されていません。Claude に「画面のIDを登録して」と伝えてください（ID: ${session.user.id}）`);
  }
  me = session.user;
  setChrome(true);
  if (!location.hash.startsWith("#/")) history.replaceState(null, "", location.pathname + "#/" + parseRoute(location.hash).page);
  route();
}

document.getElementById("logout").onclick = async () => { await sb.auth.signOut(); me = null; showLogin(); };
window.addEventListener("hashchange", route);
sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_IN" && location.hash.includes("access_token")) { history.replaceState(null, "", location.pathname); start(); } });
start();
