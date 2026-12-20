'use strict';
/* 단어콩 - 단어 연습 앱. 모든 데이터는 이 기기의 브라우저(localStorage)에만 저장됩니다. */

const KEY = 'danokong.v1';
// 상자 번호별 다음 복습까지의 간격(일). 맞히면 한 칸 올라가고, 틀리면 1번 상자로 돌아갑니다.
const INTERVAL = [0, 1, 2, 4, 7, 15, 30];
const MAXBOX = INTERVAL.length - 1;
const POS = { n: '명사', v: '동사', a: '형용사', d: '부사', x: '기타' };

const $view = document.getElementById('view');
let state = load();
let session = null;
let test = null;
let route = 'home';

/* ---------- 날짜 ---------- */
function dayStr(d) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function today() { return dayStr(new Date()); }
function addDays(str, n) {
  const [y, m, d] = str.split('-').map(Number);
  return dayStr(new Date(y, m - 1, d + n));
}

/* ---------- 저장 ---------- */
function fresh() {
  return { v: 1, words: [], deleted: [], prog: {}, log: {}, stars: 0,
    tests: [],
    settings: { newPerDay: 10, rate: 0.9, mode: 'step', voice: '' } };
}
function load() {
  let s;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
  if (!s || !Array.isArray(s.words)) s = fresh();
  s.settings = Object.assign(fresh().settings, s.settings);
  if (s.settings.typing === false) s.settings.mode = 'choice';
  delete s.settings.typing;
  s.tests = s.tests || [];
  s.deleted = s.deleted || []; s.prog = s.prog || {}; s.log = s.log || {}; s.stars = s.stars || 0;
  // 기본 단어 중 아직 없는 것(직접 지운 것은 제외)을 채워 넣습니다.
  const have = new Set(s.words.map((w) => w.id));
  BASE_WORDS.forEach((b, i) => {
    const id = 'b' + (i + 1);
    if (!have.has(id) && !s.deleted.includes(id)) {
      s.words.push({ id, w: b[0], pos: b[1], m: b[2], s: b[3], sk: b[4] });
    }
  });
  return s;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { alert('저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.'); }
}
function logOf(day) {
  if (!state.log[day]) state.log[day] = { n: 0, ok: 0, nw: 0, rv: 0, done: false };
  return state.log[day];
}

/* ---------- 도우미 ---------- */
function showNote(msg) { alert(msg); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function wordRe(w) {
  return new RegExp('(^|[^A-Za-z])(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![A-Za-z])', 'i');
}
function hasBlank(w) { return !!(w.s && wordRe(w.w).test(w.s)); }
function sentenceHtml(w, hide) {
  if (!w.s) return '';
  const m = wordRe(w.w).exec(w.s);
  if (!m) return esc(w.s);
  const start = m.index + m[1].length;
  const mid = hide ? '<span class="blank">&nbsp;</span>' : '<mark>' + esc(m[2]) + '</mark>';
  return esc(w.s.slice(0, start)) + mid + esc(w.s.slice(start + m[2].length));
}
function byId(id) { return state.words.find((w) => w.id === id); }
function norm(s) { return String(s).trim().toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' '); }

/* 발음: 기본 단어와 예문은 미리 만들어 둔 음성 파일을 틀고,
   직접 추가하거나 고친 단어는 기기의 음성 합성으로 읽습니다. */
const CLIPS = {};
const NO_WORD_CLIP = [103]; // 음성 파일을 만들지 못한 단어 번호
BASE_WORDS.forEach((b, i) => {
  if (!NO_WORD_CLIP.includes(i + 1)) CLIPS[b[0].toLowerCase()] = 'audio/w/' + (i + 1) + '.mp3';
  CLIPS[b[3]] = 'audio/s/' + (i + 1) + '.mp3';
});
const blobs = {};
const player = new Audio();
function clipOf(text) { return CLIPS[text] || CLIPS[String(text).toLowerCase()]; }
// 곧 나올 단어의 음성을 미리 받아 둡니다. 한 번 받은 파일은 인터넷이 없어도 재생됩니다.
function preload(texts) {
  texts.forEach((t) => {
    const src = t && clipOf(t);
    if (!src || blobs[src]) return;
    blobs[src] = 'loading';
    fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((bl) => { blobs[src] = URL.createObjectURL(bl); })
      .catch(() => { delete blobs[src]; });
  });
}
function speak(text) {
  if (!text) return;
  const src = clipOf(text);
  if (!src) { speakDevice(text); return; }
  try {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    const rate = state.settings.rate / 0.9;
    player.onerror = () => speakDevice(text);
    player.src = (blobs[src] && blobs[src] !== 'loading') ? blobs[src] : src;
    player.defaultPlaybackRate = rate;
    player.playbackRate = rate;
    const pr = player.play();
    if (pr && pr.catch) pr.catch((e) => { if (e && e.name === 'NotSupportedError') speakDevice(text); });
  } catch (e) { speakDevice(text); }
}
const NOVELTY = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Fred|Junior|Ralph/i;
const PREFERRED = [/natural/i, /Google US English/i, /Samantha/i, /Ava/i, /Allison/i, /Aria|Jenny/i];
function deviceVoices() {
  if (!('speechSynthesis' in window)) return [];
  const score = (v) => (/^en[-_]US/i.test(v.lang) ? 4 : 0) + (PREFERRED.some((r) => r.test(v.name)) ? 2 : 0) + (NOVELTY.test(v.name) ? -8 : 0);
  return speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang)).sort((x, y) => score(y) - score(x));
}
function speakDevice(text) {
  if (!('speechSynthesis' in window) || !text) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = state.settings.rate;
    const vs = deviceVoices();
    const v = vs.find((x) => x.voiceURI === state.settings.voice) || vs[0];
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch (e) { /* 음성 합성이 없는 기기에서는 조용히 넘어갑니다 */ }
}

function streak() {
  let d = today(), n = 0;
  if (!(state.log[d] && state.log[d].done)) d = addDays(d, -1);
  while (state.log[d] && state.log[d].done) { n++; d = addDays(d, -1); }
  return n;
}

/* ---------- 오늘 할 일 ---------- */
function plan(extra) {
  const t = today();
  const due = state.words.filter((w) => state.prog[w.id] && state.prog[w.id].due <= t);
  const unseen = state.words.filter((w) => !state.prog[w.id]);
  const quota = Math.max(0, state.settings.newPerDay - logOf(t).nw) + (extra || 0);
  return { due, news: unseen.slice(0, quota), unseen: unseen.length };
}

function startSession(extra) {
  const p = plan(extra);
  // 새 단어도 소개 화면 없이 바로 문제로 냅니다. 모르면 '모르겠어요'를 누르고 답을 본 뒤 다시 풉니다.
  const queue = shuffle(p.due).concat(p.news).map((w) => ({ id: w.id, kind: 'quiz' }));
  if (!queue.length) return;
  session = { queue, idx: 0, ok: 0, n: 0, answered: false };
  preload(queue.flatMap((q) => { const w = byId(q.id); return [w.w, w.s]; }));
  route = 'study';
  render();
}

function quizType(w, box) {
  const mode = state.settings.mode;
  if (state.words.length < 4 || mode === 'type') return 'spell';
  if (box <= 1) return 'meaning';
  if (box === 2 || mode === 'choice') return hasBlank(w) ? 'blank' : 'meaning';
  return 'spell';
}

function distractors(w, field) {
  const pool = state.words.filter((x) => x.id !== w.id && norm(x.w) !== norm(w.w) && x.m !== w.m);
  const same = shuffle(pool.filter((x) => x.pos === w.pos));
  const rest = shuffle(pool.filter((x) => x.pos !== w.pos));
  const out = [];
  for (const x of same.concat(rest)) {
    if (!out.includes(x[field])) out.push(x[field]);
    if (out.length === 3) break;
  }
  return out;
}

function grade(correct) {
  const item = session.queue[session.idx];
  const w = byId(item.id);
  session.answered = true;
  if (!item.retry) {
    const t = today(), lg = logOf(t);
    const p = state.prog[w.id];
    lg.n++; session.n++;
    if (p) lg.rv++; else lg.nw++;
    if (correct) {
      lg.ok++; session.ok++; state.stars++;
      // 처음 보는 단어를 바로 맞히면 이미 아는 단어로 보고 앞 단계를 건너뜁니다. (고르기 2단계, 쓰기 4단계)
      const box = p ? Math.min(p.box + 1, MAXBOX) : (item.type === 'spell' ? 4 : 2);
      state.prog[w.id] = { box, due: addDays(t, INTERVAL[box]) };
    } else {
      state.prog[w.id] = { box: 1, due: addDays(t, 1) };
    }
    save();
  }
  if (!correct) {
    // 틀린 단어는 몇 문제 뒤에 다시 나옵니다. 다시 풀 때는 기록이 바뀌지 않습니다.
    const at = Math.min(session.idx + 4, session.queue.length);
    session.queue.splice(at, 0, { id: item.id, kind: 'quiz', retry: true, type: item.type });
  }
  speak(w.w);
}

function next() {
  session.idx++;
  session.answered = false;
  if (session.idx >= session.queue.length) {
    if (session.n > 0) {
      const lg = logOf(today());
      if (!lg.done) { lg.done = true; state.stars += 5; session.bonus = true; }
      save();
    }
    route = 'done';
  }
  render();
}

/* ---------- 화면 ---------- */
function render() {
  document.body.classList.toggle('studying', route === 'study' || route === 'test');
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.go === route));
  ({ home: viewHome, study: viewStudy, done: viewDone, words: viewWords, edit: viewEdit,
     record: viewRecord, settings: viewSettings, testsetup: viewTestSetup, test: viewTest,
     testdone: viewTestDone }[route] || viewHome)();
  window.scrollTo(0, 0);
}

function viewHome() {
  const p = plan(0), lg = logOf(today());
  const learned = Object.keys(state.prog).length;
  const mastered = Object.values(state.prog).filter((x) => x.box >= MAXBOX).length;
  const todo = p.due.length + p.news.length;
  let action;
  if (todo) {
    action = `<p class="sub">복습 ${p.due.length}개 · 새 단어 ${p.news.length}개</p>
      <button class="btn" id="start">${lg.n ? '이어서 하기' : '시작하기'}</button>`;
  } else {
    action = `<p><b>오늘 할 공부를 다 했어요!</b></p>` +
      (p.unseen ? `<button class="btn ghost" id="more">새 단어 5개 더 하기</button>`
                : `<p class="sub">단어장의 단어를 모두 배웠어요. 단어장에서 새 단어를 추가해 보세요.</p>`);
  }
  $view.innerHTML = `
    <h1>🌱 단어콩</h1>
    <div class="stats">
      <div class="card stat"><b>⭐ ${state.stars}</b><span>모은 별</span></div>
      <div class="card stat"><b>🔥 ${streak()}</b><span>연속 학습일</span></div>
      <div class="card stat"><b>${lg.n}</b><span>오늘 푼 문제</span></div>
    </div>
    <div class="card"><h2 style="margin-top:0">오늘의 공부</h2>${action}</div>
    <div class="card"><div class="row"><div class="grow"><b>✏️ 철자 시험</b>
      <p class="sub" style="margin:2px 0 0">단어를 직접 써 보고 한꺼번에 채점해요.</p></div>
      <button class="btn small" id="totest">시험 보기</button></div></div>
    <div class="card">
      <div class="row"><b class="grow">배운 단어</b><span>${learned} / ${state.words.length}</span></div>
      <div class="bar" style="margin:10px 0"><i style="width:${state.words.length ? learned / state.words.length * 100 : 0}%"></i></div>
      <p class="sub">완전히 익힌 단어 ${mastered}개</p>
    </div>`;
  const s = document.getElementById('start'); if (s) s.onclick = () => startSession(0);
  const m = document.getElementById('more'); if (m) m.onclick = () => startSession(5);
  document.getElementById('totest').onclick = () => { route = 'testsetup'; render(); };
}

function studyTop() {
  const pct = session.idx / session.queue.length * 100;
  return `<div class="study-top"><button class="quit" id="quit" aria-label="그만하기">✕</button>
    <div class="bar"><i style="width:${pct}%"></i></div></div>`;
}
function bindQuit() {
  document.getElementById('quit').onclick = () => {
    if (confirm('공부를 멈출까요? 지금까지 푼 문제는 저장되어 있어요.')) { route = 'home'; render(); }
  };
}

function viewStudy() {
  const item = session.queue[session.idx];
  const w = byId(item.id);
  if (!w) { next(); return; }
  const p = state.prog[w.id];
  if (!item.type) item.type = quizType(w, p ? p.box : 0);
  if (item.type === 'spell') viewSpell(w, item); else viewChoice(w, item);
}

function feedbackHtml(w, correct) {
  return `<div class="feedback ${correct ? 'ok' : 'no'}">
      <b>${correct ? '정답이에요! ⭐' : '아쉬워요. 다시 한번 볼까요?'}</b>
      <p><b>${esc(w.w)}</b> — ${esc(w.m)}</p>
      ${w.s ? `<p>${sentenceHtml(w, false)}</p><p class="sub">${esc(w.sk)}</p>` : ''}
    </div><button class="btn" id="next">다음</button>`;
}

function viewChoice(w, item) {
  const blank = item.type === 'blank';
  const field = blank ? 'w' : 'm';
  if (!item.opts) item.opts = shuffle([w[field]].concat(distractors(w, field)));
  const head = blank
    ? `<div class="label">빈칸에 알맞은 단어를 골라요</div>
       <div class="sentence">${sentenceHtml(w, true)}</div><p class="sub">${esc(w.sk)}</p>`
    : `<div class="label">뜻을 골라요</div>
       <div class="row"><div class="word grow">${esc(w.w)}</div><button class="speak" id="sp" aria-label="발음 듣기">🔊</button></div>`;
  $view.innerHTML = studyTop() + `<div class="card">${head}</div>
    <div class="options">${item.opts.map((o, i) => `<button class="opt" data-i="${i}">${esc(o)}</button>`).join('')}</div>
    <div id="fb"><button class="btn ghost" id="idk" style="margin-top:14px">모르겠어요</button></div>`;
  bindQuit();
  const sp = document.getElementById('sp');
  if (sp) { sp.onclick = () => speak(w.w); speak(w.w); }
  const btns = [...document.querySelectorAll('.opt')];
  const finish = (picked) => {
    if (session.answered) return;
    const correct = !!picked && item.opts[+picked.dataset.i] === w[field];
    btns.forEach((x) => {
      x.disabled = true;
      if (item.opts[+x.dataset.i] === w[field]) x.classList.add('right');
    });
    if (picked && !correct) picked.classList.add('wrong');
    grade(correct);
    document.getElementById('fb').innerHTML = feedbackHtml(w, correct);
    document.getElementById('next').onclick = next;
  };
  btns.forEach((b) => { b.onclick = () => finish(b); });
  document.getElementById('idk').onclick = () => finish(null);
}

function viewSpell(w, item) {
  $view.innerHTML = studyTop() + `
    <div class="card">
      <div class="label">영어 단어를 써요</div>
      <div class="meaning">${esc(w.m)}</div>
      ${hasBlank(w) ? `<div class="sentence">${sentenceHtml(w, true)}</div><p class="sub">${esc(w.sk)}</p>` : ''}
    </div>
    <form id="sf" autocomplete="off">
      <input class="spell" id="in" type="text" inputmode="text" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="영어 단어 입력">
      <p class="sub center" id="hint"></p>
      <div id="act">
        <button class="btn" type="submit">확인</button>
        <button class="btn ghost" type="button" id="hb">힌트 보기</button>
        <button class="btn ghost" type="button" id="idk">모르겠어요</button>
      </div>
    </form>
    <div id="fb"></div>`;
  bindQuit();
  const input = document.getElementById('in');
  input.focus();
  document.getElementById('hb').onclick = () => {
    document.getElementById('hint').textContent = `첫 글자는 "${w.w[0]}", 모두 ${w.w.length}글자예요.`;
    input.focus();
  };
  const finish = (correct) => {
    input.readOnly = true;
    document.getElementById('act').remove();
    grade(correct);
    document.getElementById('fb').innerHTML = feedbackHtml(w, correct);
    document.getElementById('next').onclick = next;
  };
  document.getElementById('idk').onclick = () => finish(false);
  document.getElementById('sf').onsubmit = (e) => {
    e.preventDefault();
    if (session.answered) { next(); return; }
    if (!input.value.trim()) return;
    finish(norm(input.value) === norm(w.w));
  };
}

function viewDone() {
  const s = session || { n: 0, ok: 0 };
  const p = plan(0);
  $view.innerHTML = `
    <div class="big">🎉</div>
    <h1 class="center">오늘도 잘했어요!</h1>
    <div class="card center">
      <p>${s.n}문제 중 <b>${s.ok}문제</b>를 한 번에 맞혔어요.</p>
      ${s.bonus ? '<p>오늘 공부를 끝내서 <b>별 5개</b>를 더 받았어요. ⭐</p>' : ''}
      <p>🔥 연속 학습 <b>${streak()}일</b> · ⭐ 별 <b>${state.stars}개</b></p>
    </div>
    <button class="btn" id="home">처음으로</button>
    ${p.unseen ? '<button class="btn ghost" id="more">새 단어 5개 더 하기</button>' : ''}`;
  document.getElementById('home').onclick = () => { route = 'home'; render(); };
  const m = document.getElementById('more'); if (m) m.onclick = () => startSession(5);
}

/* ---------- 철자 시험 ---------- */
// 시험은 공부와 따로입니다. 복습 일정은 바꾸지 않고, 끝난 뒤에 한꺼번에 채점해 보여 줍니다.
let testOpt = { scope: 'learned', count: 10, kind: 'meaning' };
function testPool(scope) {
  return state.words.filter((w) => scope === 'all' || state.prog[w.id]);
}
function viewTestSetup() {
  const o = testOpt;
  const opt = (val, cur, label) => `<option value="${val}"${String(val) === String(cur) ? ' selected' : ''}>${label}</option>`;
  const nLearned = testPool('learned').length;
  if (!nLearned && o.scope === 'learned') o.scope = 'all';
  $view.innerHTML = `
    <h1>✏️ 철자 시험</h1>
    <form class="card" id="tf">
      <label for="ts" style="margin-top:0">시험 볼 단어</label>
      <select id="ts">${nLearned ? opt('learned', o.scope, `배운 단어 (${nLearned}개)`) : ''}${opt('all', o.scope, `단어장 전체 (${state.words.length}개)`)}</select>
      <label for="tc">문제 수</label>
      <select id="tc">${[5, 10, 20, 30].map((n) => opt(n, o.count, n + '문제')).join('')}${opt(0, o.count, '전부')}</select>
      <label for="tk">시험 방식</label>
      <select id="tk">${opt('meaning', o.kind, '뜻을 보고 쓰기')}${opt('listen', o.kind, '소리를 듣고 쓰기 (받아쓰기)')}</select>
      <p class="sub">시험이 끝나면 한꺼번에 채점해요. 시험 결과는 복습 일정을 바꾸지 않아요.</p>
      <button class="btn" type="submit">시험 시작</button>
      <button class="btn ghost" type="button" id="back">돌아가기</button>
    </form>`;
  document.getElementById('ts').onchange = (e) => { o.scope = e.target.value; };
  document.getElementById('tc').onchange = (e) => { o.count = +e.target.value; };
  document.getElementById('tk').onchange = (e) => { o.kind = e.target.value; };
  document.getElementById('back').onclick = () => { route = 'home'; render(); };
  document.getElementById('tf').onsubmit = (e) => {
    e.preventDefault();
    let ids = shuffle(testPool(o.scope)).map((w) => w.id);
    if (o.count) ids = ids.slice(0, o.count);
    startTest(ids, o.kind);
  };
}
function startTest(ids, kind) {
  if (!ids.length) return;
  test = { ids, kind, idx: 0, results: [] };
  preload(ids.map((id) => byId(id).w));
  route = 'test';
  render();
}
function viewTest() {
  const w = byId(test.ids[test.idx]);
  if (!w) { test.idx++; if (test.idx >= test.ids.length) finishTest(); else render(); return; }
  const listen = test.kind === 'listen';
  $view.innerHTML = `<div class="study-top"><button class="quit" id="quit" aria-label="그만하기">✕</button>
      <div class="bar"><i style="width:${test.idx / test.ids.length * 100}%"></i></div>
      <span class="sub">${test.idx + 1} / ${test.ids.length}</span></div>
    <div class="card">
      ${listen
        ? `<div class="label">잘 듣고 영어 단어를 써요</div>
           <div class="center"><button class="speak huge" id="sp" aria-label="다시 듣기">🔊</button></div>
           <p class="sub center" id="mh"><button class="btn small ghost" type="button" id="mb">뜻 힌트 보기</button></p>`
        : `<div class="label">뜻을 보고 영어 단어를 써요</div>
           <div class="meaning">${esc(w.m)}</div>
           ${hasBlank(w) ? `<div class="sentence">${sentenceHtml(w, true)}</div><p class="sub">${esc(w.sk)}</p>` : ''}`}
    </div>
    <form id="sf" autocomplete="off">
      <input class="spell" id="in" type="text" inputmode="text" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="영어 단어 입력">
      <button class="btn" type="submit">${test.idx + 1 === test.ids.length ? '시험 끝내기' : '다음 문제'}</button>
      <p class="sub center">모르면 비워 두고 넘어가도 돼요.</p>
    </form>`;
  document.getElementById('quit').onclick = () => {
    if (confirm('시험을 그만둘까요? 이번 시험은 기록되지 않아요.')) { test = null; route = 'home'; render(); }
  };
  const input = document.getElementById('in');
  input.focus();
  if (listen) {
    document.getElementById('sp').onclick = () => { speak(w.w); input.focus(); };
    document.getElementById('mb').onclick = () => { document.getElementById('mh').textContent = w.m; input.focus(); };
    speak(w.w);
  }
  document.getElementById('sf').onsubmit = (e) => {
    e.preventDefault();
    test.results.push({ id: w.id, typed: input.value.trim(), ok: norm(input.value) === norm(w.w) });
    test.idx++;
    if (test.idx >= test.ids.length) finishTest(); else render();
  };
}
function finishTest() {
  const ok = test.results.filter((r) => r.ok).length;
  state.stars += ok;
  state.tests.push({ d: today(), n: test.results.length, ok, kind: test.kind });
  state.tests = state.tests.slice(-100);
  save();
  route = 'testdone';
  render();
}
function viewTestDone() {
  const rs = test.results, ok = rs.filter((r) => r.ok).length;
  const wrong = rs.filter((r) => !r.ok);
  $view.innerHTML = `
    <div class="big">${ok === rs.length ? '💯' : '✏️'}</div>
    <h1 class="center">${rs.length}문제 중 ${ok}문제 정답</h1>
    <p class="center sub">맞힌 문제만큼 별 ${ok}개를 받았어요. ⭐</p>
    <div class="card"><ul class="wlist tlist">${rs.map((r, i) => {
      const w = byId(r.id);
      return `<li data-i="${i}"><span class="mk ${r.ok ? 'ok' : 'no'}">${r.ok ? '○' : '✕'}</span>
        <div class="grow"><div class="w">${esc(w.w)}</div><div class="m">${esc(w.m)}</div>
        ${r.ok ? '' : `<div class="typed">내가 쓴 답: ${r.typed ? esc(r.typed) : '(비워 둠)'}</div>`}</div>
        <button class="speak" aria-label="발음 듣기">🔊</button></li>`;
    }).join('')}</ul></div>
    ${wrong.length ? '<button class="btn" id="again">틀린 단어만 다시 시험</button>' : ''}
    <button class="btn ghost" id="home">처음으로</button>`;
  $view.querySelector('.tlist').onclick = (e) => {
    const li = e.target.closest('li[data-i]');
    if (li && e.target.closest('.speak')) speak(byId(rs[+li.dataset.i].id).w);
  };
  const again = document.getElementById('again');
  if (again) again.onclick = () => startTest(shuffle(wrong.map((r) => r.id)), test.kind);
  document.getElementById('home').onclick = () => { test = null; route = 'home'; render(); };
}

/* ---------- 단어장 ---------- */
let editing = null;
function levelBadge(id) {
  const p = state.prog[id];
  if (!p) return '<span class="lv">아직 안 배움</span>';
  if (p.box >= MAXBOX) return '<span class="lv done">익힘</span>';
  return `<span class="lv on">${p.box}단계</span>`;
}
function viewWords() {
  $view.innerHTML = `
    <h1>단어장</h1>
    <div class="row"><input class="search grow" id="q" placeholder="단어나 뜻 검색" aria-label="검색">
      <button class="btn small" id="add">+ 추가</button></div>
    <p class="sub">단어를 누르면 고치거나 지울 수 있어요. 전체 ${state.words.length}개</p>
    <ul class="wlist" id="list"></ul>`;
  const list = document.getElementById('list');
  const draw = (q) => {
    q = norm(q);
    const rows = state.words.filter((w) => !q || norm(w.w).includes(q) || w.m.includes(q));
    list.innerHTML = rows.map((w) => `<li data-id="${esc(w.id)}">
      <div class="grow"><div class="w">${esc(w.w)}</div><div class="m">${esc(w.m)}</div></div>${levelBadge(w.id)}</li>`).join('') ||
      '<li class="sub">찾는 단어가 없어요.</li>';
  };
  draw('');
  document.getElementById('q').oninput = (e) => draw(e.target.value);
  list.onclick = (e) => {
    const li = e.target.closest('li[data-id]');
    if (li) { editing = li.dataset.id; route = 'edit'; render(); }
  };
  document.getElementById('add').onclick = () => { editing = null; route = 'edit'; render(); };
}

function viewEdit() {
  const w = editing ? byId(editing) : null;
  const v = w || { w: '', pos: 'n', m: '', s: '', sk: '' };
  $view.innerHTML = `
    <h1>${w ? '단어 고치기' : '단어 추가'}</h1>
    <form id="ef" class="card" autocomplete="off">
      <label for="fw">영어 단어</label>
      <input id="fw" value="${esc(v.w)}" autocapitalize="off" autocorrect="off" spellcheck="false" required>
      <label for="fm">뜻</label>
      <input id="fm" value="${esc(v.m)}" required>
      <label for="fp">품사</label>
      <select id="fp">${Object.keys(POS).map((k) => `<option value="${k}"${k === v.pos ? ' selected' : ''}>${POS[k]}</option>`).join('')}</select>
      <label for="fs">예문 (선택)</label>
      <input id="fs" value="${esc(v.s)}" autocapitalize="off" spellcheck="false">
      <label for="fk">예문 해석 (선택)</label>
      <input id="fk" value="${esc(v.sk)}">
      <p class="warn" id="warn"></p>
      <p class="sub">예문 안에 단어가 그대로 들어 있어야 빈칸 문제가 만들어져요.</p>
      <button class="btn" type="submit">저장</button>
      <button class="btn ghost" type="button" id="cancel">취소</button>
      ${w ? '<button class="btn danger" type="button" id="del">이 단어 지우기</button>' : ''}
    </form>`;
  const g = (id) => document.getElementById(id).value.trim();
  document.getElementById('cancel').onclick = () => { route = 'words'; render(); };
  if (w) document.getElementById('del').onclick = () => {
    if (!confirm(`"${w.w}" 단어를 지울까요? 학습 기록도 함께 지워져요.`)) return;
    state.words = state.words.filter((x) => x.id !== w.id);
    delete state.prog[w.id];
    if (/^b\d+$/.test(w.id)) state.deleted.push(w.id);
    save(); route = 'words'; render();
  };
  document.getElementById('ef').onsubmit = (e) => {
    e.preventDefault();
    const nw = { w: g('fw'), pos: g('fp'), m: g('fm'), s: g('fs'), sk: g('fk') };
    const warn = document.getElementById('warn');
    if (!nw.w || !nw.m) { warn.textContent = '단어와 뜻을 모두 적어 주세요.'; return; }
    if (state.words.some((x) => norm(x.w) === norm(nw.w) && (!w || x.id !== w.id))) {
      warn.textContent = '이미 단어장에 있는 단어예요.'; return;
    }
    if (nw.s && !hasBlank(nw) && warn.dataset.asked !== nw.s) {
      warn.dataset.asked = nw.s;
      warn.textContent = '예문에 단어가 그대로 들어 있지 않아요. 이대로 저장하려면 저장을 한 번 더 누르세요.';
      return;
    }
    if (w) Object.assign(w, nw);
    else state.words.push(Object.assign({ id: 'c' + Date.now().toString(36) }, nw));
    save(); route = 'words'; render();
  };
}

/* ---------- 기록 ---------- */
function viewRecord() {
  const t = today();
  const days = [];
  for (let i = 13; i >= 0; i--) days.push(addDays(t, -i));
  const max = Math.max(1, ...days.map((d) => (state.log[d] ? state.log[d].n : 0)));
  const all = Object.values(state.log).reduce((a, l) => ({ n: a.n + l.n, ok: a.ok + l.ok }), { n: 0, ok: 0 });
  const boxes = Array(MAXBOX + 1).fill(0);
  Object.values(state.prog).forEach((p) => { boxes[p.box]++; });
  const rows = days.slice().reverse().filter((d) => state.log[d] && state.log[d].n).map((d) => {
    const l = state.log[d];
    return `<tr><td>${d.slice(5).replace('-', '/')}</td><td>${l.n}</td><td>${Math.round(l.ok / l.n * 100)}%</td><td>${l.nw}</td><td>${l.rv}</td></tr>`;
  }).join('');
  $view.innerHTML = `
    <h1>학습 기록</h1>
    <div class="stats">
      <div class="card stat"><b>${all.n}</b><span>푼 문제</span></div>
      <div class="card stat"><b>${all.n ? Math.round(all.ok / all.n * 100) + '%' : '-'}</b><span>첫 시도 정답률</span></div>
      <div class="card stat"><b>${streak()}일</b><span>연속 학습</span></div>
    </div>
    <div class="card"><b>최근 14일 동안 푼 문제 수</b>
      <div class="chart">${days.map((d) => {
        const n = state.log[d] ? state.log[d].n : 0;
        return `<div title="${d}: ${n}문제">${n || ''}<i class="${n ? '' : 'zero'}" style="height:${n / max * 80}%"></i>${+d.slice(8)}</div>`;
      }).join('')}</div>
    </div>
    <div class="card"><b>날짜별 기록</b>
      ${rows ? `<table><tr><th>날짜</th><th>문제</th><th>정답률</th><th>새 단어</th><th>복습</th></tr>${rows}</table>`
             : '<p class="sub">아직 기록이 없어요.</p>'}
    </div>
    <div class="card"><b>철자 시험 기록</b>
      ${state.tests.length ? `<table><tr><th>날짜</th><th>방식</th><th>문제</th><th>정답</th></tr>${state.tests.slice(-10).reverse().map((x) =>
        `<tr><td>${x.d.slice(5).replace('-', '/')}</td><td>${x.kind === 'listen' ? '듣고 쓰기' : '뜻 보고 쓰기'}</td><td>${x.n}</td><td>${x.ok}</td></tr>`).join('')}</table>`
        : '<p class="sub">아직 본 시험이 없어요.</p>'}
    </div>
    <div class="card"><b>단어 단계</b>
      <p class="sub">맞힐 때마다 한 단계 올라가고 복습 간격이 길어져요. 틀리면 1단계로 돌아가요. 처음 본 단어를 바로 맞히면 이미 아는 단어로 보고 앞 단계를 건너뛰어요.</p>
      <table><tr><th>단계</th><th>다음 복습까지</th><th>단어 수</th></tr>
      <tr><td>아직 안 배움</td><td>-</td><td>${state.words.length - Object.keys(state.prog).length}</td></tr>
      ${boxes.slice(1).map((c, i) => `<tr><td>${i + 1 >= MAXBOX ? '익힘' : (i + 1) + '단계'}</td><td>${INTERVAL[i + 1]}일</td><td>${c}</td></tr>`).join('')}
      </table>
    </div>`;
}

/* ---------- 설정 ---------- */
function viewSettings() {
  const st = state.settings;
  const opt = (val, cur, label) => `<option value="${val}"${String(val) === String(cur) ? ' selected' : ''}>${label}</option>`;
  $view.innerHTML = `
    <h1>설정</h1>
    <form class="card" onsubmit="return false">
      <label for="np" style="margin-top:0">하루에 배울 새 단어</label>
      <select id="np">${[3, 5, 10, 15, 20].map((n) => opt(n, st.newPerDay, n + '개')).join('')}</select>
      <label for="rt">발음 속도</label>
      <select id="rt">${opt(0.7, st.rate, '느리게')}${opt(0.9, st.rate, '보통')}${opt(1.05, st.rate, '빠르게')}</select>
      <label for="md">문제 방식</label>
      <select id="md">${opt('step', st.mode, '단계별 (고르기 → 빈칸 → 쓰기)')}${opt('type', st.mode, '처음부터 직접 쓰기')}${opt('choice', st.mode, '고르기만')}</select>
      <label for="vc">직접 추가한 단어를 읽을 기기 목소리</label>
      <select id="vc">${opt('', st.voice, '자동 선택')}${deviceVoices().map((v) => opt(esc(v.voiceURI), esc(st.voice), esc(v.name + ' (' + v.lang + ')'))).join('')}</select>
      <p class="sub">기본 단어와 예문은 미리 녹음해 둔 목소리로 들려줘요. 직접 추가하거나 고친 단어만 기기 목소리로 읽어요.</p>
      <button class="btn small ghost" type="button" id="test">녹음된 목소리 듣기</button>
      <button class="btn small ghost" type="button" id="test2">기기 목소리 듣기</button>
    </form>
    <div class="card"><b>백업</b>
      <p class="sub">단어와 기록은 이 기기의 브라우저에만 저장돼요. 브라우저 데이터를 지우면 함께 사라지니 가끔 백업해 두세요.</p>
      <button class="btn ghost" id="exp">백업 파일 내려받기</button>
      <button class="btn ghost" id="imp">백업 파일 불러오기</button>
      <input type="file" id="file" accept="application/json,.json" hidden>
    </div>
    <div class="card"><b>초기화</b>
      <p class="sub">학습 기록과 별을 지워요. 단어장은 그대로 남아요.</p>
      <button class="btn danger" id="reset">학습 기록 지우기</button>
    </div>`;
  document.getElementById('np').onchange = (e) => { st.newPerDay = +e.target.value; save(); };
  document.getElementById('rt').onchange = (e) => { st.rate = +e.target.value; save(); };
  document.getElementById('md').onchange = (e) => { st.mode = e.target.value; save(); };
  document.getElementById('vc').onchange = (e) => { st.voice = e.target.value; save(); };
  document.getElementById('test').onclick = () => speak(BASE_WORDS[1][3]);
  document.getElementById('test2').onclick = () => {
    if (!('speechSynthesis' in window)) showNote('이 브라우저는 기기 목소리를 지원하지 않아요.');
    else speakDevice('Hello! Nice to meet you.');
  };
  document.getElementById('exp').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }));
    a.download = 'danokong-backup-' + today() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const file = document.getElementById('file');
  document.getElementById('imp').onclick = () => file.click();
  file.onchange = () => {
    const f = file.files[0]; if (!f) return;
    f.text().then((txt) => {
      let s; try { s = JSON.parse(txt); } catch (e) { s = null; }
      if (!s || !Array.isArray(s.words) || !s.words.every((w) => w && w.id && w.w && w.m)) {
        alert('단어콩 백업 파일이 아니에요.'); return;
      }
      if (!confirm('지금 기기의 단어와 기록을 백업 파일 내용으로 바꿀까요?')) return;
      localStorage.setItem(KEY, JSON.stringify(s));
      state = load(); save(); render();
    });
  };
  document.getElementById('reset').onclick = () => {
    if (!confirm('학습 기록과 별을 모두 지울까요? 되돌릴 수 없어요.')) return;
    state.prog = {}; state.log = {}; state.stars = 0; save(); render();
  };
}

/* ---------- 시작 ---------- */
document.getElementById('nav').onclick = (e) => {
  const b = e.target.closest('button[data-go]');
  if (b) { route = b.dataset.go; render(); }
};
save();
render();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
