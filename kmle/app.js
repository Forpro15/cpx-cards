"use strict";
/* 국시 카드 — 카드 원본은 deck.enc(암호화). 수정·학습 기록은 기기에 저장하고 GitHub kmle-data 브랜치로 동기화 */
const REPO = "Forpro15/cpx-cards", BRANCH = "kmle-data", FILE = "state.enc", VERSION = "1.0";
const ALLEN = "https://www.allenslibrary.com/study/chapter/";
const TYPES = ["진단", "검사", "치료", "다음 조치", "자료 해석", "법규 적용", "예방", "판단", "계산"];
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const view = $("#view");
const store = {
  get(k, d) { try { const v = localStorage.getItem("kmle." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("kmle." + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem("kmle." + k); } catch {} }
};
const dayOf = t => Math.floor((t - new Date(t).getTimezoneOffset() * 6e4) / 864e5);
const today = () => dayOf(Date.now());
const isoDay = s => Math.floor(Date.parse(s + "T00:00:00Z") / 864e5);
const dayText = d => { const x = new Date(d * 864e5); return `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일`; };
const fmt = n => n.toLocaleString("ko-KR");

/* ---------- 암호화 ---------- */
let VAULT, KEY;
const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0));
const pipe = async (u8, st) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(st)).arrayBuffer());
const gzip = u8 => pipe(u8, new CompressionStream("gzip")), gunzip = u8 => pipe(u8, new DecompressionStream("gzip"));
const open_ = async u8 => new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u8.subarray(0, 12) }, KEY, u8.subarray(12)));
async function seal(u8) { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, KEY, u8)); const o = new Uint8Array(12 + ct.length); o.set(iv); o.set(ct, 12); return o; }
const importKey = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
async function deriveRaw(code) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(VAULT.salt), iterations: VAULT.iter }, k, 256));
}

/* ---------- 덱과 상태 ---------- */
let SUBJ = [], DIMS = [], BASE = new Map(), CARDS = [], BYID = new Map();
/* c: 학습 기록 [첫날, 마지막시각, 연속정답, 다음날, 틀린수, 본수] · e: 수정 · st: 별표 [0/1, 시각] · log: 날짜→기기→[맞음, 틀림] */
const blank = () => ({ v: 1, c: {}, e: {}, st: {}, log: {}, set: { exam: "2027-01-07", t: 0 }, r: 0 });
let S = blank();
const DEV = store.get("dev") || (() => { const d = Math.random().toString(36).slice(2, 8); store.set("dev", d); return d; })();
const WEIGHT = l => /26/.test(l.split(" ")[0]) ? 3 : /25/.test(l.split(" ")[0]) ? 2.5 : /24/.test(l.split(" ")[0]) ? 2 : /23/.test(l.split(" ")[0]) ? 1.5 : 1;

function sanitize(html) {
  const doc = new DOMParser().parseFromString("<div>" + String(html ?? "") + "</div>", "text/html");
  const walk = n => [...n.childNodes].map(c => {
    if (c.nodeType === 3) return esc(c.data);
    if (c.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(c.tagName)) return "";
    const t = c.tagName, inner = walk(c);
    if (t === "BR") return "<br>";
    if (t === "B" || t === "STRONG") return `<b>${inner}</b>`;
    if (t === "MARK") return `<mark>${inner}</mark>`;
    if (t === "SPAN" && /^c-[rb]$/.test(c.className)) return `<span class="${c.className}">${inner}</span>`;
    if (t === "DIV" || t === "P") return (c.previousSibling ? "<br>" : "") + inner;
    return inner;
  }).join("");
  return walk(doc.body.firstChild).replace(/(<br>)+$/, "").trim();
}
const plain = h => { const d = new DOMParser().parseFromString(String(h).replace(/<br>/g, " "), "text/html"); return d.body.textContent; };

function rebuild() {
  CARDS = []; BYID = new Map();
  const add = c => {
    c.ex = [...new Set(c.x.map(x => x[0].split(" ")[0]))];
    c.w = c.x.reduce((s, x) => s + WEIGHT(x[0]), 0);
    c.txt = (c.i + SUBJ[c.s] + c.u + plain(c.q + " " + c.k + " " + c.a + " " + c.e) + c.ex.join("")).toLowerCase().replace(/\s/g, "");
    CARDS.push(c); BYID.set(c.i, c);
  };
  for (const b of BASE.values()) {
    const e = S.e[b.i];
    if (e && e.x) continue;
    const c = { ...b, q: esc(b.q), k: esc(b.k), a: esc(b.a), e: esc(b.e) };
    if (e && !e.o) { for (const f of "qkae") if (e[f] != null) c[f] = sanitize(e[f]); if (e.s != null && SUBJ[e.s]) c.s = e.s; if (e.u) c.u = e.u; c.edited = true; }
    add(c);
  }
  for (const [i, e] of Object.entries(S.e)) if (!BASE.has(i) && !e.x && e.a != null)
    add({ i, s: SUBJ[e.s] ? e.s : 0, u: e.u || "내가 만든 카드", y: "직접 추가", q: sanitize(e.q), k: sanitize(e.k), a: sanitize(e.a), e: sanitize(e.e), t: [], x: [], b: "", mine: true, edited: true });
}

/* 학습 상태 */
const rec = id => { const r = S.c[id]; return r && r[5] > 0 ? r : null; };
const isWrong = id => { const r = rec(id); return !!r && r[4] > 0 && r[2] < 2; };
const starred = id => !!(S.st[id] && S.st[id][0]);
const examDay = () => isoDay(S.set.exam);
function plan() {
  const t = today(), D = examDay() - t, days = Math.max(1, D - 1);
  let unseen = 0, fresh = 0; const due = [];
  for (const c of CARDS) { const r = rec(c.i); if (!r) unseen++; else { if (r[0] === t) fresh++; if (r[3] <= t) due.push(c); } }
  const quota = Math.ceil((unseen + fresh) / days), left = Math.max(0, Math.min(unseen, quota - fresh));
  return { D, days, unseen, fresh, due, quota, left };
}
const rnd = new Map(), jitter = c => { if (!rnd.has(c.i)) rnd.set(c.i, Math.random()); return rnd.get(c.i); };
const byWeight = a => [...a].sort((x, y) => y.w - x.w || jitter(x) - jitter(y));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let saveT; const flush = () => { clearTimeout(saveT); saveT = null; if (!store.set("state", S)) toast("기기 저장 공간이 부족합니다. 설정에서 백업 파일을 저장하세요."); };
function changed() { clearTimeout(saveT); saveT = setTimeout(flush, 250); syncSoon(); }
function logDay(ok, d) { const t = today(), l = (S.log[t] ||= {}), a = (l[DEV] ||= [0, 0]); a[ok ? 0 : 1] = Math.max(0, a[ok ? 0 : 1] + d); }
const dayCount = d => Object.values(S.log[d] || {}).reduce((s, a) => s + a[0] + a[1], 0);

/* ---------- 합치기 · 동기화 ---------- */
function merge(a, b) {
  const o = blank(), pick = (x, y, t) => { const r = { ...x }; for (const k in y) if (!r[k] || t(y[k]) > t(r[k])) r[k] = y[k]; return r; };
  o.r = Math.max(a.r || 0, b.r || 0);
  o.c = pick(a.c || {}, b.c || {}, r => r[1]); for (const k in o.c) if (o.c[k][1] <= o.r) delete o.c[k];
  o.e = pick(a.e || {}, b.e || {}, r => r.t); o.st = pick(a.st || {}, b.st || {}, r => r[1]);
  o.set = ((b.set && b.set.t) || 0) > ((a.set && a.set.t) || 0) ? b.set : a.set;
  for (const l of [a.log || {}, b.log || {}]) for (const d in l) for (const v in l[d]) { const x = (o.log[d] ||= {})[v]; if (!x || l[d][v][0] + l[d][v][1] > x[0] + x[1]) o.log[d][v] = l[d][v]; }
  return o;
}
const sorted = x => Array.isArray(x) || !x || typeof x !== "object" ? x : Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])]));
const canon = s => JSON.stringify(sorted(s));
const validState = o => o && typeof o === "object" && ["c", "e", "st", "log", "set"].every(k => o[k] && typeof o[k] === "object" && !Array.isArray(o[k]));
let syncing = false, again = false, syncT, lastPush = 0, syncMsg = "", syncErr = false;
const token = () => store.get("token", "");
const api = (path, o = {}) => fetch("https://api.github.com/repos/" + REPO + path, { cache: "no-store", ...o, headers: { Accept: "application/vnd.github+json", ...(token() ? { Authorization: "Bearer " + token() } : {}), ...o.headers } });
function syncSoon() {
  if (!token()) return;
  clearTimeout(syncT); syncT = setTimeout(sync, Date.now() - lastPush > 180000 ? 4000 : 45000);
}
function setSync(m, err = false) { syncMsg = m; syncErr = err; const el = $("#syncMsg"); if (el) { el.textContent = m; el.hidden = !m; el.style.color = err ? "var(--miss)" : ""; } }
async function sync() {
  if (!KEY || !navigator.onLine) return setSync("오프라인입니다. 연결되면 다시 맞춥니다.");
  if (syncing) { again = true; return; }
  syncing = true; clearTimeout(syncT); setSync("맞추는 중…");
  try {
    for (let n = 0; n < 4; n++) {
      const r = await api(`/contents/${FILE}?ref=${BRANCH}`);
      if (r.status === 401) throw Error("GitHub 토큰이 만료됐거나 잘못됐습니다. 새 토큰을 넣으세요.");
      if (r.status === 403 || r.status === 429) throw Error("GitHub 요청 한도에 걸렸습니다. 잠시 뒤 다시 시도하세요.");
      let sha, remote = null;
      if (r.ok) { const j = await r.json(); sha = j.sha; const o = JSON.parse(new TextDecoder().decode(await gunzip(await open_(unb64(j.content))))); if (!validState(o)) throw Error("저장소의 기록 파일을 읽을 수 없습니다."); remote = o; }
      else if (r.status !== 404) throw Error("GitHub 응답 오류 " + r.status);
      if (remote) { const before = canon(S), m = merge(S, remote); if (canon(m) !== before) { const ed = canon(m.e) !== canon(S.e); S = m; flush(); if (ed) rebuild(); refreshQuiet(); } }
      const body = canon(S);
      if (remote && body === canon(remote)) { done("모든 기기와 같은 상태입니다."); break; }
      if (!token()) { done(remote ? "저장된 기록을 받아왔습니다. 이 기기의 변경을 올리려면 토큰이 필요합니다." : ""); break; }
      const p = await api(`/contents/${FILE}`, { method: "PUT", body: JSON.stringify({ message: "sync", branch: BRANCH, sha, content: b64(await seal(await gzip(new TextEncoder().encode(body)))) }) });
      if (p.ok) { lastPush = Date.now(); done("모든 기기에 반영했습니다."); break; }
      if (p.status === 409 || p.status === 422) { await new Promise(f => setTimeout(f, 700 * (n + 1))); if (n === 3) throw Error("다른 기기와 동시에 저장됐습니다. 다시 시도하세요."); continue; }
      if (p.status === 401 || p.status === 403 || p.status === 404) throw Error("토큰에 저장 권한이 없습니다. cpx-cards 저장소의 Contents를 Read and write로 설정하세요.");
      throw Error("저장 실패 " + p.status);
    }
  } catch (e) { setSync(e.name === "OperationError" ? "저장소 기록의 잠금 코드가 다릅니다." : e instanceof TypeError ? "GitHub에 연결하지 못했습니다." : e.message, true); }
  syncing = false; if (again) { again = false; syncSoon(); }
  function done(m) { store.set("synced", Date.now()); setSync(m); }
}
/* 다른 기기의 변경을 받았을 때, 입력·학습 중인 화면은 건드리지 않음 */
function refreshQuiet() { if (!/^#\/(play|edit|new|pick|find|set)/.test(location.hash)) render(); }

/* ---------- 공통 조각 ---------- */
let toastT;
function toast(m, label, fn) {
  const t = $("#toast"); t.innerHTML = `<span>${esc(m)}</span>${label ? `<button>${esc(label)}</button>` : ""}`; t.hidden = false;
  if (label) $("button", t).onclick = () => { t.hidden = true; fn(); };
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, label ? 6000 : 2600);
}
const top_ = (title, back) => `<header class="top">${back ? `<button class="back" data-act="back" aria-label="뒤로">‹</button>` : ""}<h1>${esc(title)}</h1></header>`;
const href = u => u[0] === "~" ? ALLEN + u.slice(1) : u;
const link = ([t, u]) => `<a href="${esc(href(u))}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`;
const pics = c => (c.p || []).map(n => `<button class="pic" data-zoom="${n}" aria-label="사진 크게 보기" style="aspect-ratio:${DIMS[n][0]}/${DIMS[n][1]}"><img data-img="${n}" alt="판독 자료"></button>`).join("");
const question = c => `${c.q ? `<div class="stem">${c.q}</div>` : ""}${c.k ? `<div class="ask">${c.k}</div>` : ""}${pics(c)}`;
const answer = c => `<div class="ans">${c.a}</div>${c.e ? `<div class="exp">${c.e}</div>` : ""}
  <div class="src">${c.t.map(link).join("")}${c.x.map(link).join("")}${(c.l || []).map(link).join("")}</div>
  <div class="credit">${esc([c.u, c.i[0] === "K" ? c.i : "직접 추가", c.edited && !c.mine ? "수정함" : ""].filter(Boolean).join(", "))}${c.r ? "<br>" + esc(c.r) : ""}</div>`;
const imgURL = new Map();
function loadImg(n) {
  if (!imgURL.has(n)) { const p = fetch(`img/${n}.enc?v=${VAULT.v}`).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => open_(new Uint8Array(b))).then(u => URL.createObjectURL(new Blob([u], { type: "image/webp" }))); p.catch(() => imgURL.delete(n)); imgURL.set(n, p); }
  return imgURL.get(n);
}
const hydrate = (r = view) => $$("img[data-img]:not([src])", r).forEach(im => loadImg(+im.dataset.img).then(u => im.src = u, () => im.alt = "사진을 불러오지 못했습니다. 연결을 확인하세요."));
const share = (a, b) => b ? (100 * a / b).toFixed(2) + "%" : "0%";
function progressOf(list) { let seen = 0, wrong = 0; for (const c of list) { if (rec(c.i)) seen++; if (isWrong(c.i)) wrong++; } return { seen, wrong, n: list.length }; }
const meter = p => `<span class="meter"><i style="width:${share(p.seen - p.wrong, p.n)}"></i><i style="width:${share(p.wrong, p.n)}"></i></span>`;
const group = (list, f) => { const m = new Map(); for (const c of list) { const k = f(c); m.has(k) ? m.get(k).push(c) : m.set(k, [c]); } return m; };

/* ---------- 화면: 학습 ---------- */
function vHome() {
  const p = plan(), t = today(), ex = examDay(), total = p.left + p.due.length;
  const past = Object.keys(S.log).map(Number).filter(d => dayCount(d) > 0), start = Math.max(Math.min(t, ...past), ex - 13);
  let strip = "";
  if (p.D >= 0 && t >= start) { for (let d = start; d <= ex + 1; d++) { const n = dayCount(d), goal = Math.max(1, p.quota); strip += `<div class="day${d === t ? " now" : ""}${d >= ex ? " exam" : ""}" title="${dayText(d)}${n ? `, ${n}번 풂` : ""}"><i>${d < ex && n ? `<b style="height:${Math.min(100, 100 * n / goal)}%"></b>` : ""}</i>${new Date(d * 864e5).getUTCDate()}</div>`; } strip = `<div class="strip" aria-hidden="true">${strip}</div>`; }
  const sess = store.get("sess"), live = sess && sess.i < sess.ids.length;
  const sets = [
    ["wrong", "오답", CARDS.filter(c => isWrong(c.i))], ["star", "별표", CARDS.filter(c => starred(c.i))],
    ["hot", "두 번 이상 나온 기출", CARDS.filter(c => c.x.length > 1)], ["recent", "2026년 기출", CARDS.filter(c => c.ex.some(e => /^MD26|^임종평26/.test(e)))],
    ["pic", "사진·심전도 판독", CARDS.filter(c => c.p)]];
  const g = group(CARDS, c => c.s);
  view.innerHTML = `
    <div class="dday-line"><div class="dday num">${p.D > 0 ? "D-" + p.D : p.D >= -1 ? "시험일" : "시험 끝"}</div>
      <p class="small muted">${p.D < -1 ? "설정에서 시험일을 바꿀 수 있습니다" : p.unseen ? `하루 ${fmt(p.quota)}장이면<br>${dayText(t + p.days - 1)}에 한 바퀴` : "모든 카드를 한 번씩 봤습니다"}</p></div>
    ${strip}
    ${live ? `<button class="btn main today" data-act="resume"><span>${esc(sess.title)} 이어서</span><span class="num">${fmt(sess.ids.length - sess.i)}장 남음</span></button>` : ""}
    ${live && sess.d === t && sess.title === TODAY ? "" : `<button class="btn ${live ? "" : "main"} today" data-act="today" ${total ? "" : "disabled"} ${live ? 'style="margin-top:8px"' : ""}><span>${total ? "오늘 할 카드" : "오늘 할 카드를 끝냈습니다"}</span><span class="num">${total ? `새 카드 ${fmt(p.left)}, 복습 ${fmt(p.due.length)}` : ""}</span></button>`}
    <section><h2>골라서 풀기</h2><div class="list">
      ${sets.map(([k, n, l]) => `<button class="item" data-act="set" data-k="${k}" ${l.length ? "" : "disabled"}><span class="t">${n}</span><span class="n num">${fmt(l.length)}장</span></button>`).join("")}
      <a class="item" href="#/pick"><span class="t">과목·유형·회차 직접 고르기</span><span class="n">›</span></a></div></section>
    <section><h2>과목별</h2><div class="list">${SUBJ.map((s, i) => { const q = progressOf(g.get(i) || []); return `<a class="item" href="#/s/${i}"><span class="t">${esc(s)}</span><span class="n num">${fmt(q.seen)} / ${fmt(q.n)}</span>${meter(q)}</a>`; }).join("")}</div></section>`;
}
function setCards(k) { return CARDS.filter(c => k === "wrong" ? isWrong(c.i) : k === "star" ? starred(c.i) : k === "hot" ? c.x.length > 1 : k === "recent" ? c.ex.some(e => /^MD26|^임종평26/.test(e)) : !!c.p); }
const TODAY = "오늘 할 카드", SETNAME = { wrong: "오답", star: "별표", hot: "반복 기출", recent: "2026년 기출", pic: "사진 판독" };

/* ---------- 화면: 과목 · 소단원 ---------- */
function startRow(list, title) {
  const un = list.filter(c => !rec(c.i)), wr = list.filter(c => isWrong(c.i));
  startRow.l = { un, wr, all: list, title };
  return `<div class="row even"><button class="btn main" data-act="go" data-k="un" ${un.length ? "" : "disabled"}>안 본 카드 ${un.length}</button><button class="btn" data-act="go" data-k="wr" ${wr.length ? "" : "disabled"}>오답 ${wr.length}</button><button class="btn" data-act="go" data-k="all">전체 ${list.length}</button></div>`;
}
function vSubject(i) {
  const list = CARDS.filter(c => c.s === i), g = [...group(list, c => c.u)].map(([u, l]) => ({ u, l, x: new Set(l.flatMap(c => c.x.map(x => x[1]))).size }));
  view.innerHTML = top_(SUBJ[i], true) + startRow(list, SUBJ[i]) + `<section><h2>소단원 ${g.length}개</h2><div class="list">${g.map(o => { const p = progressOf(o.l); return `<a class="item" href="#/t/${i}/${encodeURIComponent(o.u)}"><span class="t">${esc(o.u)}</span><span class="n num">${o.x ? `<span class="ex">기출 ${o.x}</span>` : ""}${p.seen} / ${p.n}</span>${meter(p)}</a>`; }).join("")}</div></section>
    <div class="row" style="margin-top:20px"><a class="btn" href="#/new/${i}">카드 추가</a></div>`;
}
function vTopic(i, u) {
  const list = CARDS.filter(c => c.s === i && c.u === u);
  view.innerHTML = top_(u, true) + (list.length ? startRow(list, u) : "") + `<section>${list.map(listCard).join("") || "<p>이 소단원에는 카드가 없습니다.</p>"}</section><div class="row" style="margin-top:20px"><a class="btn" href="#/new/${i}/${encodeURIComponent(u)}">카드 추가</a></div>`;
}
function listCard(c) {
  const st = [starred(c.i) && "★", isWrong(c.i) && "오답", c.x.length && `기출 ${c.x.length}회`, c.p && "사진", c.edited && "수정함"].filter(Boolean).join("  ");
  return `<article class="lc" data-id="${esc(c.i)}"><button data-act="toggle" aria-expanded="false"><span class="meta">${esc(SUBJ[c.s])}, ${esc(c.u)}${st ? "　" + st : ""}</span><br>${c.q} <b>${c.k}</b></button><div class="body" hidden></div></article>`;
}

/* ---------- 화면: 찾기 ---------- */
let find = { q: "", f: "all", n: 40 };
const FINDS = { all: ["전체", () => true], wrong: ["오답", c => isWrong(c.i)], star: ["별표", c => starred(c.i)], edit: ["수정한 카드", c => c.edited], pic: ["사진", c => c.p] };
function vFind() {
  view.innerHTML = top_("카드 찾기") + `<input type="search" id="fq" placeholder="병명, 약, 검사, 회차 (예: MD2607)" value="${esc(find.q)}" aria-label="카드 검색" autocomplete="off">
    <div class="chips" style="margin-top:12px">${Object.entries(FINDS).map(([k, v]) => `<button class="chip" data-act="ff" data-k="${k}" aria-pressed="${find.f === k}">${v[0]}</button>`).join("")}</div><div id="fr" style="margin-top:16px"></div>`;
  results();
}
function results() {
  const words = find.q.toLowerCase().split(/\s+/).filter(Boolean), l = CARDS.filter(c => FINDS[find.f][1](c) && words.every(w => c.txt.includes(w)));
  $("#fr").innerHTML = `<p class="small muted num">${fmt(l.length)}장</p>` + l.slice(0, find.n).map(listCard).join("") + (l.length > find.n ? `<button class="btn" data-act="more" style="width:100%;margin-top:14px">더 보기</button>` : "") + (l.length ? "" : `<p style="margin-top:12px">맞는 카드가 없습니다. 단어를 줄이거나 ‘전체’로 바꿔 보세요.</p>`) + `<div class="row" style="margin-top:20px"><a class="btn" href="#/new">카드 추가</a></div>`;
}

/* ---------- 화면: 직접 고르기 ---------- */
let pick = { s: [], y: [], x: [], st: "all", o: "w" };
const EXAMS = () => { const m = new Set(CARDS.flatMap(c => c.ex)), key = e => { const n = e.match(/(\d\d)(\d\d)?(?:-(\d))?/); return +n[1] * 100 + (+(n[2] || 0)) + (+(n[3] || 0)) + (e.startsWith("MD") ? 50 : 0); }; return [...m].sort((a, b) => key(b) - key(a)); };
const pickList = () => CARDS.filter(c => (!pick.s.length || pick.s.includes(c.s)) && (!pick.y.length || pick.y.includes(c.y)) && (!pick.x.length || c.ex.some(e => pick.x.includes(e))) && (pick.st === "all" || (pick.st === "un" ? !rec(c.i) : isWrong(c.i))));
function vPick() {
  const chips = (k, opts) => `<div class="chips">${opts.map(([v, n]) => `<button class="chip" data-act="pk" data-k="${k}" data-v="${esc(v)}" aria-pressed="${Array.isArray(pick[k]) ? pick[k].map(String).includes(String(v)) : pick[k] === v}">${esc(n)}</button>`).join("")}</div>`;
  const n = pickList().length;
  view.innerHTML = top_("직접 고르기", true) + `<p class="muted">아무것도 고르지 않은 항목은 전체로 봅니다.</p>
    <section><h2>과목</h2>${chips("s", SUBJ.map((s, i) => [i, s]))}</section><section><h2>유형</h2>${chips("y", TYPES.map(t => [t, t]))}</section>
    <section><h2>기출 회차</h2>${chips("x", EXAMS().map(e => [e, e]))}</section>
    <section><h2>카드 상태</h2>${chips("st", [["all", "전체"], ["un", "안 본 카드"], ["wr", "오답"]])}</section>
    <section><h2>순서</h2>${chips("o", [["w", "최근 기출부터"], ["r", "무작위"], ["n", "단원 순서"]])}</section>
    <div class="stickybar"><button class="btn main" data-act="pgo" ${n ? "" : "disabled"}>${n ? fmt(n) + "장 풀기" : "맞는 카드가 없습니다"}</button></div>`;
}

/* ---------- 화면: 분석 ---------- */
function vStat() {
  const g = group(CARDS, c => c.s), all = progressOf(CARDS); let ok = 0, ms = 0;
  for (const d in S.log) for (const v in S.log[d]) { ok += S.log[d][v][0]; ms += S.log[d][v][1]; }
  const topics = [...group(CARDS, c => c.s + "/" + c.u)].map(([, l]) => ({ s: l[0].s, u: l[0].u, l, x: new Set(l.flatMap(c => c.x.map(x => x[1]))).size, r: new Set(l.flatMap(c => c.x.filter(x => /^MD26|^임종평26|^MD25|^임종평25/.test(x[0])).map(x => x[1]))).size }));
  const row = o => { const p = progressOf(o.l); return `<tr><td><a href="#/t/${o.s}/${encodeURIComponent(o.u)}">${esc(o.u)}<br><span class="small muted" style="font-weight:400">${esc(SUBJ[o.s])}</span></a></td><td>${o.x}</td><td>${o.r}</td><td>${p.seen} / ${p.n}</td></tr>`; };
  const weak = topics.map(o => ({ ...o, w: o.l.filter(c => isWrong(c.i)).length })).filter(o => o.w).sort((a, b) => b.w - a.w || b.x - a.x).slice(0, 10);
  view.innerHTML = top_("분석") + `<p>${all.seen ? `${fmt(all.n)}장 가운데 ${fmt(all.seen)}장을 봤고, 푼 횟수 중 ${Math.round(100 * ok / Math.max(1, ok + ms))}%를 맞혔습니다. 오답은 ${fmt(all.wrong)}장 남았습니다.` : `아직 푼 카드가 없습니다. 카드를 풀면 과목별 진도와 약한 소단원이 여기에 나옵니다.`}</p>
    ${weak.length ? `<section><h2>오답이 많은 소단원</h2><div class="list">${weak.map(o => `<a class="item" href="#/t/${o.s}/${encodeURIComponent(o.u)}"><span class="t">${esc(o.u)}</span><span class="n num">오답 ${o.w}</span></a>`).join("")}</div></section>` : ""}
    <section><h2>과목별 진도와 기출 비중</h2><table class="tbl"><thead><tr><th>과목</th><th>기출 문항</th><th>본 카드</th><th>오답</th></tr></thead><tbody>${SUBJ.map((s, i) => { const l = g.get(i) || [], p = progressOf(l); return `<tr><td><a href="#/s/${i}">${esc(s)}</a></td><td>${new Set(l.flatMap(c => c.x.map(x => x[1]))).size}</td><td>${p.seen} / ${p.n}</td><td>${p.wrong}</td></tr>`; }).join("")}</tbody></table></section>
    <section><h2>기출이 가장 많이 연결된 소단원</h2><p class="small muted">카드에 연결된 서로 다른 기출 문항 수입니다. 최근은 2025·2026년 회차입니다.</p><table class="tbl"><thead><tr><th>소단원</th><th>전체</th><th>최근</th><th>본 카드</th></tr></thead><tbody>${topics.sort((a, b) => b.x - a.x || b.r - a.r).slice(0, 30).map(row).join("")}</tbody></table></section>`;
}

/* ---------- 화면: 설정 ---------- */
function vSet() {
  const del = Object.entries(S.e).filter(([, e]) => e.x), ed = CARDS.filter(c => c.edited).length, sy = store.get("synced", 0);
  const url = "https://github.com/settings/personal-access-tokens/new?name=kmle-cards&description=" + encodeURIComponent("국시 카드 동기화") + "&target_name=Forpro15&expires_in=90&contents=write";
  view.innerHTML = top_("설정") + `
    <section style="margin-top:0"><h2>배경</h2><div class="pals">${[["white", "화이트"], ["black", "블랙"], ["green", "진한 녹색"]].map(([k, n]) => `<button class="pal" data-act="pal" data-p="${k}" aria-pressed="${pal() === k}">${n}</button>`).join("")}</div></section>
    <section><h2>시험일</h2><input type="date" id="exam" value="${esc(S.set.exam)}" aria-label="시험일"><p class="small muted" style="margin-top:6px">하루에 볼 새 카드 수를 이 날짜에 맞춰 나눕니다.</p></section>
    <section><h2>기기 간 동기화</h2>
      ${token() ? `<p>켜져 있습니다. 수정한 카드, 오답, 별표, 진도가 자동으로 맞춰집니다.</p><div class="row" style="margin-top:10px"><button class="btn main" data-act="sync">지금 맞추기</button><button class="btn" data-act="untoken">이 기기에서 끄기</button></div>`
      : `<p>GitHub 토큰을 기기마다 한 번 넣으면 아이폰, 아이패드, 맥에서 수정한 카드와 진도가 자동으로 같아집니다.</p>
        <ol class="steps"><li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">GitHub 토큰 만들기</a>를 엽니다.</li><li>Repository access에서 Only select repositories를 누르고 cpx-cards만 고릅니다.</li><li>Permissions의 Contents가 Read and write인지 보고 Generate token을 누릅니다.</li><li>나온 토큰을 복사해 아래에 붙여 넣습니다.</li></ol>
        <input type="password" id="tok" placeholder="github_pat_…" autocomplete="off" aria-label="GitHub 토큰"><div class="row" style="margin-top:8px"><button class="btn main" data-act="token">동기화 켜기</button><button class="btn" data-act="sync">저장된 기록 받아오기</button></div>
        <p class="small muted" style="margin-top:8px">토큰은 이 기기에만 저장되고 GitHub 외에는 보내지 않습니다.</p>`}
      <p id="syncMsg" class="note" ${syncMsg || sy ? "" : "hidden"} style="${syncErr ? "color:var(--miss)" : ""}">${esc(syncMsg || (sy ? "마지막 동기화 " + new Date(sy).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : ""))}</p></section>
    <section><h2>백업 파일</h2><p>토큰 없이 옮기려면 iCloud Drive에 저장한 뒤 다른 기기에서 불러오세요. 불러오면 더 최근에 바뀐 쪽이 남습니다.</p><div class="row" style="margin-top:10px"><button class="btn" data-act="export">iCloud에 전체 저장</button><label class="btn" tabindex="0">불러오기<input type="file" id="imp" accept=".json,application/json" multiple hidden></label></div></section>
    <section><h2>내가 바꾼 카드</h2><div class="list"><button class="item" data-act="edited" ${ed ? "" : "disabled"}><span class="t">수정하거나 추가한 카드</span><span class="n num">${ed}장</span></button>
      ${del.map(([i]) => `<div class="item"><span class="small">${esc(BASE.has(i) ? BASE.get(i).q + " " + BASE.get(i).k : plain(S.e[i].k || S.e[i].q || i))}</span><button class="btn" data-act="restore" data-id="${esc(i)}">되살리기</button></div>`).join("")}</div>${del.length ? "" : `<p class="small muted" style="margin-top:6px">지운 카드는 여기에서 되살릴 수 있습니다.</p>`}</section>
    <section><h2>기타</h2><p class="small">잠금 코드 <b>${esc(store.get("code", ""))}</b></p><p class="small muted">버전 ${VERSION}, 카드 ${fmt(CARDS.length)}장</p><div class="row" style="margin-top:12px"><button class="btn danger" data-act="reset">학습 기록 지우기</button></div></section>`;
}
const pal = () => store.get("pal", "white");
function setPal(p) { store.set("pal", p); document.documentElement.dataset.pal = p; $('meta[name="theme-color"]').content = { white: "#ffffff", black: "#000000", green: "#0f2e22" }[p]; }
async function exportFile() {
  const n = new Date(), z = x => String(x).padStart(2, "0"), name = `국시카드_전체백업_${n.getFullYear()}${z(n.getMonth() + 1)}${z(n.getDate())}-${z(n.getHours())}${z(n.getMinutes())}.json`;
  const f = new File([JSON.stringify({ app: "kmle-cards", savedAt: n.toISOString(), state: S })], name, { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [f] }) && matchMedia("(pointer:coarse)").matches) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function importFiles(files) {
  let n = 0; for (const f of files) try { const o = JSON.parse(await f.text()); if (o.app === "kmle-cards" && validState(o.state)) { S = merge(S, o.state); n++; } } catch {}
  if (!n) return toast("국시 카드 백업 파일이 아닙니다.");
  flush(); rebuild(); changed(); render(); toast("백업을 불러왔습니다.");
}

/* ---------- 화면: 수정 ---------- */
let editing = null;
function vEdit(id, s0, u0) {
  const c = id ? BYID.get(id) : { i: null, s: s0 || 0, u: u0 || "", q: "", k: "", a: "", e: "" };
  if (!c) { view.innerHTML = top_("카드 수정", true) + "<p>지워진 카드입니다. 설정에서 되살릴 수 있습니다.</p>"; return; }
  editing = c;
  const fld = (k, n) => `<div class="field"><span id="l-${k}">${n}</span><div class="ed" contenteditable="true" data-f="${k}" role="textbox" aria-multiline="true" aria-labelledby="l-${k}">${c[k]}</div></div>`;
  view.innerHTML = top_(id ? "카드 수정" : "카드 추가", true) + `<div class="fmt" role="toolbar" aria-label="글자 서식"><button data-fmt="b"><b>굵게</b></button><button data-fmt="mark"><mark>형광펜</mark></button><button data-fmt="c-r"><span class="c-r">빨강</span></button><button data-fmt="c-b"><span class="c-b">파랑</span></button><button data-fmt="x">서식 지우기</button></div>
    ${fld("q", "상황")}${pics(c)}${fld("k", "질문")}${fld("a", "정답")}${fld("e", "해설")}
    <label class="field"><span>과목</span><select id="es">${SUBJ.map((s, i) => `<option value="${i}" ${i === c.s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
    <label class="field"><span>소단원</span><input type="text" id="eu" value="${esc(c.u)}" list="ul" autocomplete="off"><datalist id="ul">${[...new Set(CARDS.map(x => x.u))].map(u => `<option value="${esc(u)}">`).join("")}</datalist></label>
    <div class="row" style="margin-top:28px"><button class="btn main" data-act="save" style="flex:1">저장</button>${id ? `${c.edited && !c.mine ? `<button class="btn" data-act="orig">원래대로</button>` : ""}<button class="btn danger" data-act="del">삭제</button>` : ""}</div>`;
  hydrate();
}
function format(kind) {
  const sel = getSelection(); if (!sel.rangeCount || sel.isCollapsed) return toast("바꿀 글자를 먼저 선택하세요.");
  const r = sel.getRangeAt(0), box = n => (n.nodeType === 1 ? n : n.parentElement).closest(".ed"), ed = box(r.startContainer);
  if (!ed || ed !== box(r.endContainer)) return toast("한 칸 안에서 글자를 선택하세요.");
  const frag = r.extractContents(); let node;
  if (kind === "x") node = document.createTextNode(frag.textContent);
  else { node = document.createElement(kind === "b" ? "b" : kind === "mark" ? "mark" : "span"); if (kind[0] === "c") { node.className = kind; $$(".c-r,.c-b", frag).forEach(x => x.replaceWith(...x.childNodes)); } node.append(frag); }
  r.insertNode(node);
  if (kind === "x") { let p = node.parentElement; while (p && p !== ed) { const after = p.cloneNode(false); while (node.nextSibling) after.append(node.nextSibling); p.after(node, after); if (!after.textContent) after.remove(); if (!p.textContent) p.remove(); p = node.parentElement; } }
  sel.removeAllRanges(); const n = document.createRange(); n.selectNodeContents(node); sel.addRange(n);
}
function saveEdit() {
  const v = {}; $$(".ed").forEach(d => v[d.dataset.f] = sanitize(d.innerHTML));
  if (!plain(v.a).trim() || !(plain(v.q) + plain(v.k)).trim()) return toast("질문과 정답을 적어 주세요.");
  const s = +$("#es").value, u = $("#eu").value.trim(), c = editing, id = c.i || "U" + Date.now().toString(36) + DEV.slice(0, 2);
  S.e[id] = { ...v, s, u: u || c.u || "내가 만든 카드", t: Date.now() };
  rebuild(); changed(); history.back(); toast(c.i ? "저장했습니다." : "카드를 추가했습니다.");
}
function setEdit(id, v) { const old = S.e[id]; S.e[id] = { ...v, t: Date.now() }; rebuild(); changed(); return old; }

/* ---------- 학습 화면 ---------- */
let P = null, shown = false;
function begin(list, title) { P = { ids: list.map(c => c.i), i: 0, ok: 0, miss: 0, bad: [], hist: [], title, d: today() }; shown = false; keep(); location.hash = "#/play"; }
const keep = () => store.set("sess", P && { ...P, hist: P.hist.slice(-30) });
function vPlay() {
  if (!P) { P = store.get("sess"); shown = false; }
  if (!P) { location.replace("#/"); return; }
  while (P.i < P.ids.length && !BYID.has(P.ids[P.i])) P.ids.splice(P.i, 1);
  if (P.i >= P.ids.length) return vEnd();
  const c = BYID.get(P.ids[P.i]), n = P.ids.length, star = starred(c.i);
  view.innerHTML = `<div class="pbar"><button class="x" data-act="quit" aria-label="학습 닫기">×</button><button data-act="undo" ${P.hist.length ? "" : "disabled style='opacity:.35'"}>되돌리기</button><span class="sp num">${fmt(P.i + 1)} / ${fmt(n)}</span><button class="star" data-act="star" aria-pressed="${star}" aria-label="별표">${star ? "★" : "☆"}</button><button data-act="edit">수정</button></div>
    <div class="prog"><i style="width:${share(P.ok, n)}"></i><i style="width:${share(P.miss, n)}"></i></div>
    <div class="stage"><div class="verdict l">몰랐음</div><div class="verdict r">알았음</div><div class="verdict u">나중에</div>
      <article class="pcard"><div class="meta"><span>${esc(SUBJ[c.s])}</span><span>${[isWrong(c.i) && "오답", c.x.length && `기출 ${c.x.length}회`].filter(Boolean).join(", ")}</span></div>${question(c)}<div class="reveal" hidden>${answer(c)}</div></article></div>
    <div class="judge"></div><div class="keys">Space 정답 보기, ← 몰랐음, → 알았음, ↑ 나중에, ↓ 되돌리기, S 별표, E 수정</div>`;
  hydrate(); paintJudge();
  const nx = BYID.get(P.ids[P.i + 1]); if (nx && nx.p) nx.p.forEach(x => loadImg(x).catch(() => {}));
}
function paintJudge() {
  $(".pcard .reveal").hidden = !shown;
  $(".judge").innerHTML = shown ? `<button class="no" data-act="no">몰랐음</button><button class="yes" data-act="yes">알았음</button>` : `<button class="show" data-act="show">정답 보기</button>`;
}
function reveal() { if (shown) return; shown = true; paintJudge(); const p = $(".pcard"), r = $(".reveal"), over = r.offsetTop + Math.min(r.offsetHeight, 130) - p.clientHeight; if (over > 0) p.scrollTo({ top: over, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); }
function judge(ok) {
  if (!shown) return reveal();
  const id = P.ids[P.i], t = today(), old = S.c[id], r = old && old[5] > 0 ? [...old] : [t, 0, 0, 0, 0, 0], ex = examDay();
  if (ok) { r[2]++; let d = t + (r[4] ? [1, 3, 6][Math.min(r[2], 3) - 1] : [6, 10][Math.min(r[2], 2) - 1]); if (r[4] && d >= ex && t < ex - 1) d = ex - 1; r[3] = d; P.ok++; }
  else { r[2] = 0; r[4]++; r[3] = t + 1; P.miss++; if (!P.bad.includes(id)) P.bad.push(id); P.ids.splice(Math.min(P.ids.length, P.i + 11), 0, id); }
  r[1] = Date.now(); r[5]++; S.c[id] = r; logDay(ok, 1);
  P.hist.push({ k: "j", id, old: old || null, ok }); P.i++; next();
}
function later() { const id = P.ids[P.i]; if (P.i === P.ids.length - 1) return toast("마지막 카드입니다."); P.ids.splice(P.i, 1); P.ids.push(id); P.hist.push({ k: "l", id }); next(); }
function undo() {
  const h = P.hist.pop(); if (!h) return toast("되돌릴 카드가 없습니다.");
  if (h.k === "l") { const j = P.ids.lastIndexOf(h.id); if (j >= 0) P.ids.splice(j, 1); P.ids.splice(P.i, 0, h.id); }
  else { if (!h.ok) { const j = P.ids.indexOf(h.id, P.i); if (j >= 0) P.ids.splice(j, 1); } P.i = Math.max(0, P.i - 1); h.ok ? P.ok-- : P.miss--; if (!h.ok && !P.hist.some(x => x.id === h.id && x.ok === false)) P.bad = P.bad.filter(x => x !== h.id); logDay(h.ok, -1); const o = h.old ? [...h.old] : [0, 0, 0, 0, 0, 0]; o[1] = Date.now(); S.c[h.id] = o; }
  next();
}
function next() { shown = false; keep(); changed(); vPlay(); }
function vEnd() {
  const bad = P.bad.map(i => BYID.get(i)).filter(Boolean), first = P.ok + P.miss;
  view.innerHTML = `<div class="pbar"><button class="x" data-act="quit" aria-label="학습 닫기">×</button><button data-act="undo" ${P.hist.length ? "" : "disabled style='opacity:.35'"}>되돌리기</button><span class="sp"></span></div><div class="end"><p class="big num">${fmt(new Set(P.ids).size)}장 완료</p><p style="margin-top:8px">${bad.length ? `${fmt(bad.length)}장을 틀렸습니다. 내일 복습에 다시 나옵니다.` : first ? "모두 맞혔습니다." : ""}</p>
    <div class="row" style="margin-top:20px">${bad.length ? `<button class="btn main" data-act="redo">틀린 ${bad.length}장 다시 풀기</button>` : ""}<button class="btn" data-act="quit">학습으로 돌아가기</button></div><section>${bad.map(listCard).join("")}</section></div>`;
}

/* ---------- 밀어서 넘기기 ---------- */
let sw = null, swiped = 0;
document.addEventListener("touchstart", e => {
  const p = e.target.closest && e.target.closest(".pcard"); if (!p || e.touches.length > 1) { sw = null; return; }
  sw = { p, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, dy: 0, lock: "", fits: p.scrollHeight <= p.clientHeight + 2 };
}, { passive: true });
document.addEventListener("touchmove", e => {
  if (!sw) return; if (e.touches.length > 1) { reset_(); return; }
  sw.dx = e.touches[0].clientX - sw.x; sw.dy = e.touches[0].clientY - sw.y;
  if (!sw.lock && Math.hypot(sw.dx, sw.dy) > 10) sw.lock = Math.abs(sw.dx) > Math.abs(sw.dy) * 1.1 ? "x" : sw.fits ? "y" : "scroll";
  if (sw.lock === "x" || sw.lock === "y") {
    if (e.cancelable) e.preventDefault();
    sw.p.classList.remove("home"); sw.p.style.transform = sw.lock === "x" ? `translateX(${sw.dx}px) rotate(${sw.dx / 40}deg)` : `translateY(${sw.dy * .6}px)`;
    const a = v => Math.max(0, Math.min(1, (v - 20) / 60));
    $(".verdict.r").style.opacity = shown && sw.lock === "x" ? a(sw.dx) : 0; $(".verdict.l").style.opacity = shown && sw.lock === "x" ? a(-sw.dx) : 0; $(".verdict.u").style.opacity = sw.lock === "y" ? a(-sw.dy) : 0;
  }
}, { passive: false });
function reset_() { if (!sw) return; sw.p.classList.add("home"); sw.p.style.transform = ""; $$(".verdict").forEach(v => v.style.opacity = 0); sw = null; }
document.addEventListener("touchend", () => {
  if (!sw) return; const { p, dx, dy, lock } = sw; if (lock) swiped = Date.now();
  const go = (tf, fn) => { sw = null; p.classList.add("go"); p.style.transform = tf; p.style.opacity = 0; setTimeout(fn, 150); };
  if (lock === "x" && Math.abs(dx) > 80) { if (!shown) { reset_(); reveal(); } else go(`translateX(${dx > 0 ? 120 : -120}%)`, () => judge(dx > 0)); }
  else if (lock === "y" && dy < -80 && P.i < P.ids.length - 1) go("translateY(-110%)", later);
  else if (lock === "y" && dy > 80 && P.hist.length) go("translateY(110%)", undo);
  else reset_();
});
document.addEventListener("touchcancel", reset_);

/* ---------- 조작 ---------- */
const play = () => location.hash === "#/play" && P && P.i < P.ids.length;
const ACT = {
  back: () => history.length > 1 ? history.back() : location.hash = "#/",
  today() { const p = plan(), fresh = byWeight(CARDS.filter(c => !rec(c.i))).slice(0, p.left), due = shuffle(p.due), out = []; const every = due.length ? Math.max(1, Math.floor(fresh.length / due.length)) : 0; let d = 0; fresh.forEach((c, i) => { out.push(c); if (every && (i + 1) % every === 0 && d < due.length) out.push(due[d++]); }); begin([...out, ...due.slice(d)], TODAY); },
  resume() { P = store.get("sess"); shown = false; location.hash = "#/play"; },
  set: b => begin(byWeight(setCards(b.dataset.k)), SETNAME[b.dataset.k]),
  go(b) { const o = startRow.l; begin(byWeight(o[b.dataset.k]), o.title + { un: "", wr: " 오답", all: " 전체" }[b.dataset.k]); },
  toggle(b) { const a = b.closest(".lc"), d = $(".body", a), c = BYID.get(a.dataset.id); if (d.hidden) { d.innerHTML = `${pics(c)}<div style="margin-top:12px">${answer(c)}</div><div class="row" style="margin-top:12px"><a class="btn" href="#/edit/${encodeURIComponent(c.i)}">수정</a><button class="btn" data-act="lstar">${starred(c.i) ? "별표 빼기" : "별표"}</button></div>`; hydrate(d); } d.hidden = !d.hidden; b.setAttribute("aria-expanded", !d.hidden); },
  lstar(b) { const id = b.closest(".lc").dataset.id; S.st[id] = [starred(id) ? 0 : 1, Date.now()]; changed(); b.textContent = starred(id) ? "별표 빼기" : "별표"; },
  ff(b) { find.f = b.dataset.k; find.n = 40; $$('[data-act="ff"]').forEach(x => x.setAttribute("aria-pressed", x === b)); results(); },
  more() { find.n += 60; results(); },
  pk(b) { const k = b.dataset.k, v = k === "s" ? +b.dataset.v : b.dataset.v; if (Array.isArray(pick[k])) pick[k] = pick[k].includes(v) ? pick[k].filter(x => x !== v) : [...pick[k], v]; else pick[k] = v; const y = scrollY; vPick(); scrollTo(0, y); },
  pgo() { const l = pickList(); begin(pick.o === "w" ? byWeight(l) : pick.o === "r" ? shuffle(l) : l, "직접 고른 카드"); },
  pal(b) { setPal(b.dataset.p); vSet(); }, sync, export: exportFile,
  async token() { const t = $("#tok").value.trim(); if (!/^(github_pat_|ghp_)\w+/.test(t)) return toast("github_pat_로 시작하는 토큰을 붙여 넣으세요."); store.set("token", t); await sync(); if (syncErr) { store.del("token"); $("#syncMsg").hidden = false; } else { toast("동기화를 켰습니다."); if (location.hash === "#/set") vSet(); } },
  untoken() { store.del("token"); setSync(""); vSet(); toast("이 기기의 토큰을 지웠습니다."); },
  edited() { find = { q: "", f: "edit", n: 40 }; location.hash = "#/find"; },
  restore(b) { const id = b.dataset.id, e = { ...S.e[id] }; delete e.x; setEdit(id, e.a != null ? e : { o: 1 }); vSet(); toast("카드를 되살렸습니다."); },
  reset() { if (confirm("모든 기기의 진도와 오답 기록을 지웁니다. 수정한 카드와 별표는 남습니다. 지울까요?")) { S.c = {}; S.log = {}; S.r = Date.now(); P = null; store.del("sess"); changed(); render(); toast("학습 기록을 지웠습니다."); } },
  save: saveEdit,
  orig() { setEdit(editing.i, { o: 1 }); history.back(); toast("원래 카드로 돌렸습니다."); },
  del() { const id = editing.i, cur = S.e[id] ? { ...S.e[id] } : { o: 1 }; setEdit(id, { ...cur, x: 1 }); history.back(); toast("카드를 삭제했습니다.", "실행 취소", () => { setEdit(id, cur); render(); }); },
  show: reveal, yes: () => judge(true), no: () => judge(false), undo,
  star(b) { const id = P.ids[P.i]; S.st[id] = [starred(id) ? 0 : 1, Date.now()]; changed(); const on = starred(id); b = $(".pbar .star"); b.textContent = on ? "★" : "☆"; b.setAttribute("aria-pressed", on); },
  edit: () => location.hash = "#/edit/" + encodeURIComponent(P.ids[P.i]),
  quit() { if (P && P.i >= P.ids.length) { P = null; store.del("sess"); } location.hash = "#/"; },
  redo() { const l = P.bad.map(i => BYID.get(i)).filter(Boolean); P = null; begin(shuffle(l), "틀린 카드"); vPlay(); }
};
document.addEventListener("click", e => {
  const z = e.target.closest("[data-zoom]"); if (z) { e.preventDefault(); if (Date.now() - swiped > 350) loadImg(+z.dataset.zoom).then(u => { const o = $("#zoom"); o.className = ""; o.innerHTML = `<img src="${u}" alt="판독 자료 확대"><button>닫기</button>`; o.hidden = false; $("button", o).focus(); }, () => {}); return; }
  if (e.target.closest("#zoom")) { const o = $("#zoom"); e.target.closest("button") ? o.hidden = true : o.classList.toggle("in"); return; }
  const b = e.target.closest("[data-act]"); if (b && !b.disabled) return void (ACT[b.dataset.act] && ACT[b.dataset.act](b));
  if (e.target.closest(".pcard") && !e.target.closest("a") && Date.now() - swiped > 350 && !String(getSelection())) reveal();
});
document.addEventListener("pointerdown", e => { const b = e.target.closest && e.target.closest("[data-fmt]"); if (b) e.preventDefault(); });
document.addEventListener("mousedown", e => { if (e.target.closest("[data-fmt]")) e.preventDefault(); });
document.addEventListener("click", e => { const b = e.target.closest("[data-fmt]"); if (b) format(b.dataset.fmt); });
document.addEventListener("paste", e => { if (e.target.closest && e.target.closest(".ed")) { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); } });
document.addEventListener("input", e => { if (e.target.id === "fq") { find.q = e.target.value; find.n = 40; clearTimeout(vFind.t); vFind.t = setTimeout(results, 120); } });
document.addEventListener("change", e => {
  if (e.target.id === "exam" && /^\d{4}-\d\d-\d\d$/.test(e.target.value)) { S.set = { exam: e.target.value, t: Date.now() }; changed(); toast("시험일을 바꿨습니다."); }
  if (e.target.id === "imp") importFiles([...e.target.files]);
});
document.addEventListener("keydown", e => {
  if (!$("#zoom").hidden) { if (e.key === "Escape") $("#zoom").hidden = true; return; }
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
  if (!play()) { if (location.hash === "#/play" && e.key === "Escape") ACT.quit(); return; }
  const k = e.key, f = { " ": () => reveal(), Enter: () => reveal(), ArrowRight: () => judge(true), ArrowLeft: () => judge(false), 1: () => judge(false), 2: () => judge(true), ArrowUp: later, ArrowDown: undo, Escape: ACT.quit, s: () => ACT.star(), e: ACT.edit, "ㄴ": () => ACT.star(), "ㄷ": ACT.edit }[k];
  if (f && !((k === "Enter" || k === " ") && e.target.closest("button,a"))) { e.preventDefault(); if (!e.repeat) f(); }
});

/* ---------- 이동 ---------- */
const scrolls = new Map(); let lastHash = "";
function render() {
  const h = location.hash || "#/", a = h.slice(2).split("/").map(decodeURIComponent);
  document.body.classList.toggle("playing", a[0] === "play"); $("#tabs").hidden = false;
  $$("#tabs a").forEach(x => { const on = x.getAttribute("href") === (/^(find|stat|set)$/.test(a[0]) ? "#/" + a[0] : "#/"); on ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current"); });
  ({ "": vHome, s: () => vSubject(+a[1]), t: () => vTopic(+a[1], a.slice(2).join("/")), pick: vPick, find: vFind, stat: vStat, set: vSet, play: vPlay, edit: () => vEdit(a[1]), new: () => vEdit(null, +a[1] || 0, a[2]) }[a[0]] || vHome)();
}
addEventListener("hashchange", () => { render(); scrollTo(0, scrolls.get(location.hash) || 0); lastHash = location.hash; });
addEventListener("scroll", () => scrolls.set(location.hash, scrollY), { passive: true });
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => { if (document.hidden) { flush(); if (token()) sync(); } else if (KEY) { if (location.hash === "" || location.hash === "#/") render(); sync(); } });
addEventListener("online", () => KEY && sync());

/* ---------- 시작 ---------- */
async function loadDeck() {
  const r = await fetch("deck.enc?v=" + VAULT.v); if (!r.ok) throw Error("net");
  const d = JSON.parse(new TextDecoder().decode(await gunzip(await open_(new Uint8Array(await r.arrayBuffer())))));
  SUBJ = d.subjects; DIMS = d.dims; BASE = new Map(d.cards.map(c => [c.i, c]));
}
function lock(msg) {
  document.body.classList.remove("playing"); $("#tabs").hidden = true;
  view.innerHTML = `<form class="lock"><h1>국시 카드</h1><p>잠금 코드를 한 번 넣으면 이 기기에서는 다시 묻지 않습니다.</p><input type="text" id="code" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="잠금 코드"><button class="btn main">카드 열기</button><p id="lm" role="alert" style="color:var(--miss)">${esc(msg || "")}</p></form>`;
  $("form").onsubmit = e => { e.preventDefault(); unlock($("#code").value); };
}
async function unlock(input) {
  const code = input.toUpperCase().replace(/[^0-9A-Z]/g, ""); if (code.length !== 16) return $("#lm").textContent = "코드는 글자와 숫자 16자리입니다.";
  $("#lm").textContent = ""; const b = $("form .btn"); b.disabled = true; b.textContent = "여는 중…";
  try { const raw = await deriveRaw(code); KEY = await importKey(raw); await loadDeck(); store.set("key", b64(raw)); store.set("code", code.match(/.{4}/g).join("-")); start(); }
  catch (e) { KEY = null; lock(e.name === "OperationError" ? "코드가 맞지 않습니다. 다시 확인하세요." : "카드를 내려받지 못했습니다. 연결을 확인하고 다시 시도하세요."); }
}
function start() { const s = store.get("state"); if (validState(s)) S = { ...blank(), ...s }; rebuild(); render(); sync(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }
(async () => {
  setPal(pal());
  if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
  try { VAULT = await (await fetch("vault.json", { cache: "no-cache" })).json(); } catch { view.innerHTML = `<div class="lock"><h1>국시 카드</h1><p>카드를 내려받지 못했습니다. 인터넷에 연결한 뒤 다시 여세요.</p></div>`; return; }
  const m = location.hash.match(/^#code=([\w-]+)/); if (m) history.replaceState(null, "", location.pathname);
  const k = store.get("key");
  if (k) { try { KEY = await importKey(unb64(k)); await loadDeck(); return start(); } catch (e) { KEY = null; if (e.name === "OperationError") store.del("key"); else { view.innerHTML = `<div class="lock"><h1>국시 카드</h1><p>카드를 내려받지 못했습니다. 인터넷에 연결한 뒤 다시 여세요.</p></div>`; return; } } }
  lock(); if (m) unlock(m[1]);
})();
