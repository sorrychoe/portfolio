const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const track = (...e) => window.gtag?.('event', ...e);
const press = (buttons, on) => buttons.forEach((b) => b.setAttribute('aria-pressed', b === on));

/* ---------- 버티포트 타일의 작은 지도 ---------- */
const TAU = Math.PI * 2;
function fit(canvas, { width, height } = canvas.getBoundingClientRect()) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

const mini = $('.v-map');
function drawMini() {
  const { ctx, width, height } = fit(mini);
  if (!width) return;
  const css = getComputedStyle(mini);
  const k = Math.max(width / MAP.w, height / MAP.h) * 1.15;
  const ox = width / 2 - 455 * k, oy = height / 2 - 470 * k;
  const dot = (x, y, r) => { ctx.beginPath(); ctx.arc(ox + x * k, oy + y * k, r, 0, TAU); ctx.fill(); };
  ctx.fillStyle = css.color; // 타일 글자색을 옅게 써서 테마를 따라간다
  ctx.globalAlpha = 0.28;
  for (const [, , p] of MAP.clusters) for (let i = 0; i < p.length; i += 2) dot(p[i], p[i + 1], 1.3);
  ctx.globalAlpha = 1;
  ctx.fillStyle = css.borderTopColor;
  for (const [x, y] of MAP.sites) dot(x, y, 3.2);
}
new ResizeObserver(drawMini).observe(mini);

/* ---------- 버티포트 상세: 군집 지도 ---------- */
const map = $('#map');
const cmap = { t: 0, hot: -1, run: 0 };
// 점마다 출발 위치를 고정해 두고 실제 좌표로 모은다
const starts = MAP.clusters.map(([, , p]) => p.map(() => Math.random()));
const SHOWN = { name: $('#map-name').textContent, count: $('#map-count').textContent };

function drawMap() {
  const { ctx, width, height, k, paper } = cmap;
  const t = paper ? 1 : cmap.t;
  if (!width) return;
  ctx.clearRect(0, 0, width, height);
  MAP.clusters.forEach(([, , pts], c) => {
    const e = 1 - (1 - Math.min(1, Math.max(0, (t - (c % 12) / 30) / 0.6))) ** 3;
    const hot = c === cmap.hot;
    ctx.fillStyle = paper ? '#7d8a9a' : hot ? '#fff' : cmap.hot < 0 ? 'rgba(255,255,255,.65)' : 'rgba(255,255,255,.28)';
    ctx.beginPath();
    const r = hot ? 2.6 : Math.max(1, k * 2.2);
    for (let i = 0; i < pts.length; i += 2) {
      const x = starts[c][i] * width * (1 - e) + pts[i] * k * e;
      const y = starts[c][i + 1] * height * (1 - e) + pts[i + 1] * k * e;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
    }
    ctx.fill();
  });
  const grow = Math.max(0, (t - 0.8) / 0.2);
  ctx.fillStyle = paper ? '#173f85' : '#ffd02e';
  for (const [x, y] of MAP.sites) {
    ctx.beginPath();
    ctx.arc(x * k, y * k, Math.max(2.2, k * 5) * grow, 0, TAU);
    ctx.fill();
  }
}
function playMap() {
  cancelAnimationFrame(cmap.run);
  if (calm.matches) { cmap.t = 1; return drawMap(); }
  const begin = performance.now();
  const step = (now) => {
    cmap.t = Math.min(1, Math.max(0, (now - begin) / 1900));
    drawMap();
    if (cmap.t < 1) cmap.run = requestAnimationFrame(step);
  };
  cmap.run = requestAnimationFrame(step);
}
function setCluster(c) {
  if (c === cmap.hot) return;
  cmap.hot = c;
  const hit = MAP.clusters[c];
  $('#map-name').textContent = hit ? `${hit[0]} 일대` : SHOWN.name;
  $('#map-count').textContent = hit ? `수요 지점 ${hit[1]}개` : SHOWN.count;
  $$('#top5 button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.c === c));
  drawMap();
}
function pickCluster(e) {
  const b = map.getBoundingClientRect();
  const x = (e.clientX - b.left) / cmap.k, y = (e.clientY - b.top) / cmap.k;
  let best = 35 ** 2, hot = -1;
  MAP.clusters.forEach(([, , p], c) => {
    for (let i = 0; i < p.length; i += 2) {
      const d = (p[i] - x) ** 2 + (p[i + 1] - y) ** 2;
      if (d < best) { best = d; hot = c; }
    }
  });
  setCluster(hot);
}
map.addEventListener('pointermove', pickCluster);
map.addEventListener('pointerdown', pickCluster);
MAP.clusters.map(([name, n], c) => ({ name, n, c })).sort((a, b) => b.n - a.n).slice(0, 5).forEach(({ name, n, c }) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.c = c;
  b.setAttribute('aria-pressed', 'false');
  b.innerHTML = `<span>${name}</span><b>${n}개</b>`;
  b.addEventListener('click', () => setCluster(c === cmap.hot ? -1 : c));
  $('#top5').append(b);
});
$('#map-again').addEventListener('click', () => { setCluster(-1); playMap(); });
function sizeMap(paper) {
  Object.assign(cmap, fit(map, paper), { paper: !!paper });
  cmap.k = cmap.width / MAP.w;
  drawMap();
}
new ResizeObserver(() => { if (!cmap.paper) sizeMap(); }).observe(map);

/* ---------- 첫 화면: 분야 워드클라우드 ---------- */
const words = $('.words');
const wordBtns = $$('button', words);
const cloudOut = $('.cloud-out');
const cloudHint = cloudOut.innerHTML;
// 큰 단어부터 가운데에서 나선을 따라 나가며 처음 만나는 빈자리에 놓는다
function placeWords(k) {
  const W = words.clientWidth, H = words.clientHeight, done = [];
  words.style.setProperty('--k', k);
  return wordBtns.every((b) => {
    const w = b.offsetWidth, h = b.offsetHeight;
    for (let a = 0; a < 400; a += 0.15) {
      const x = W / 2 + a * 1.5 * Math.cos(a) * (W / H) - w / 2, y = H / 2 + a * 1.5 * Math.sin(a) - h / 2;
      if (x < 0 || y < 0 || x + w > W || y + h > H) continue;
      if (done.some((d) => x < d.x + d.w && d.x < x + w && y < d.y + d.h && d.y < y + h)) continue;
      done.push({ x, y, w, h });
      b.style.left = `${x}px`;
      b.style.top = `${y}px`;
      return true;
    }
    return false;
  });
}
function layWords() {
  if (!words.clientWidth) return;
  for (let k = 1.3; k > 0.5 && !placeWords(k); k -= 0.05);
}
function pickWord(b) {
  const on = b.getAttribute('aria-pressed') === 'true' ? null : b;
  const ids = on?.dataset.p ? on.dataset.p.split(' ') : [];
  press(wordBtns, on);
  words.classList.toggle('picked', !!on);
  wordBtns.forEach((w) => w.classList.toggle('near', w.dataset.p.split(' ').some((id) => ids.includes(id))));
  // 코드나 자료를 공개할 수 없는 분야는 data-p가 비어 있다
  cloudOut.innerHTML = on && !ids.length ? `<p>${on.textContent}은 이력서를 참고하세요.</p>` : on ? `<p>${on.textContent} 관련 프로젝트 ${ids.length}개</p><ul>${ids.map((id) => `<li><a href="#${id}">${$(`.tile a[href="#${id}"] h3`).textContent}</a></li>`).join('')}</ul>` : cloudHint;
}
wordBtns.forEach((b, i) => { b.style.setProperty('--i', i); b.addEventListener('click', () => pickWord(b)); });
new ResizeObserver(layWords).observe(words);
document.fonts.addEventListener('loadingdone', layWords); // 글꼴이 바뀌면 글자 폭도 바뀐다

/* ---------- 테마 ---------- */
const themeBtn = $('#theme');
const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
const syncTheme = () => { themeBtn.setAttribute('aria-pressed', isDark()); drawMini(); };
themeBtn.addEventListener('click', () => {
  root.dataset.theme = isDark() ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  syncTheme();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncTheme);

/* ---------- 화면 전환: 목록 ↔ 프로젝트 ---------- */
const cases = $$('.case');
const siteTitle = document.title;
let current = null, homeY = 0;
const findCase = () => cases.find((c) => '#' + c.id === location.hash) || null;

function show(next) {
  const prev = current;
  current = next;
  cases.forEach((c) => c.classList.toggle('open', c === next));
  root.dataset.view = next ? 'case' : 'home';
  document.title = next ? `${$('.name', next).textContent} | 최재성` : siteTitle;
  const menu = $('.bar-top nav a');
  next ? menu.setAttribute('aria-current', 'true') : menu.removeAttribute('aria-current');
  if (next) {
    track('select_content', { content_type: 'project', content_id: next.id });
    scrollTo({ top: 0, behavior: 'instant' });
    $('h2', next).focus({ preventScroll: true });
    if (next.id === 'vertiport') playMap();
  } else if (prev && ['', '#projects'].includes(location.hash)) {
    scrollTo({ top: homeY, behavior: 'instant' });
    $(`.tile a[href="#${prev.id}"]`).focus({ preventScroll: true });
  } else if (location.hash) {
    $(location.hash)?.scrollIntoView();
  }
}
function route() {
  const next = findCase();
  if (next === current) return;
  const prev = current;
  if (!document.startViewTransition || calm.matches) return show(next);
  // 누른 타일이 상세 화면의 제목 영역으로 이어지도록 같은 이름을 붙인다
  const tileOf = (c) => c && $(`.tile a[href="#${c.id}"]`);
  const from = prev ? $('.case-head', prev) : tileOf(next);
  const to = next ? $('.case-head', next) : tileOf(prev);
  if (from) from.style.viewTransitionName = 'case';
  const vt = document.startViewTransition(() => {
    if (from) from.style.viewTransitionName = '';
    show(next);
    if (to) to.style.viewTransitionName = 'case';
  });
  vt.finished.finally(() => { if (to) to.style.viewTransitionName = ''; });
}
history.scrollRestoration = 'manual';
addEventListener('scroll', () => { if (!current && !findCase()) homeY = scrollY; }, { passive: true });
addEventListener('hashchange', route);

/* ---------- 필터 ---------- */
const filters = $$('#filter button');
filters.forEach((b) => b.addEventListener('click', () => {
  const apply = () => {
    press(filters, b);
    $('.tiles').classList.toggle('filtered', b.dataset.k !== 'all');
    $$('.tile').forEach((t) => { t.hidden = b.dataset.k !== 'all' && t.dataset.kind !== b.dataset.k; });
  };
  document.startViewTransition && !calm.matches ? document.startViewTransition(apply) : apply();
}));

/* ---------- 파이프라인 ---------- */
const pipe = $('#pipe');
const flows = $$('.pl', pipe);
const pickBtns = $$('#pipe-pick button');
const runBtns = $$('#pipe-run button');
let timers = [];
const allDone = () => $$('li', pipe).forEach((s) => { s.classList.remove('stop', 'skip-step'); s.classList.add('done'); });
function runPipe() {
  timers.forEach(clearTimeout);
  const flow = $('.pl.on', pipe);
  const ok = runBtns[0].getAttribute('aria-pressed') === 'true';
  const at = +flow.dataset.fail;
  const steps = $$('li', flow);
  const gap = calm.matches ? 0 : 420;
  $('.pipe-msg', pipe).textContent = '실행 중입니다.';
  steps.forEach((s) => s.classList.remove('done', 'stop', 'skip-step'));
  timers = steps.map((s, i) => setTimeout(() => {
    s.classList.add(ok || i < at ? 'done' : i === at ? 'stop' : 'skip-step');
    if (i === steps.length - 1) $('.pipe-msg', pipe).textContent = ok ? flow.dataset.ok : flow.dataset.bad;
  }, gap * (i + 1)));
}
pickBtns.forEach((b) => b.addEventListener('click', () => {
  press(pickBtns, b);
  flows.forEach((f) => f.classList.toggle('on', f.id === `pl-${b.dataset.p}`));
  runPipe();
}));
runBtns.forEach((b) => b.addEventListener('click', () => { press(runBtns, b); runPipe(); }));
allDone();

/* ---------- 빌라 시뮬레이터: 헤도닉 회귀 계수(로그 단위) ---------- */
const unitPrice = (age, area, floor) => {
  const g = age / 10, a = Math.log(area / 50);
  const f = { '-1': -0.353, 1: -0.025, 2: 0, 4: -0.006, 5: -0.006 + 0.032 }[floor];
  return 100 * Math.exp(-0.555 * g + 0.101 * g * g - 0.155 * a + 0.243 * a * a + (area < 20 ? -0.293 : 0) + f);
};
console.assert(Math.round(unitPrice(0, 50, 2)) === 100 && Math.round(unitPrice(0, 50, -1)) === 70, '시뮬레이터 계수 오류');
const sim = { age: $('#sim-age'), area: $('#sim-area'), floor: $('#sim-floor') };
function drawSim() {
  const age = +sim.age.value, area = +sim.area.value, floor = sim.floor.value;
  $('#out-age').textContent = age ? `${age}년` : '신축';
  $('#out-area').textContent = `${area}㎡`;
  $('#sim-val').textContent = Math.round(unitPrice(age, area, floor));
  const X = (v) => 30 + v * 9, Y = (v) => 165 - v * 0.95;
  let d = '';
  for (let i = 0; i <= 40; i++) d += `${i ? 'L' : 'M'}${X(i)},${Y(unitPrice(i, area, floor)).toFixed(1)}`;
  $('#sim-curve').innerHTML = `<line x1="30" x2="390" y1="165" y2="165"/><line x1="30" x2="390" y1="${Y(100)}" y2="${Y(100)}" stroke-dasharray="3 4"/>
    <text x="0" y="${Y(100) + 4}">100</text><text x="16" y="169">0</text><text x="30" y="185">신축</text><text x="${X(20)}" y="185" text-anchor="middle">20년</text><text x="390" y="185" text-anchor="end">40년</text>
    <path d="${d}"/><circle cx="${X(age)}" cy="${Y(unitPrice(age, area, floor))}" r="8"/>`;
}
Object.values(sim).forEach((el) => el.addEventListener('input', drawSim));
drawSim();

/* ---------- 토픽 ---------- */
const topicBtns = $$('#topics button');
topicBtns.forEach((b) => b.addEventListener('click', () => {
  press(topicBtns, b);
  const g = $(`#topics g[data-i="${b.dataset.i}"]`);
  $$('#topics g').forEach((x) => x.classList.toggle('on', x === g));
  g.parentNode.insertBefore(g, $('#topics .ax')); // 고른 선을 맨 위로
}));

/* ---------- 인쇄: 조작한 상태와 상관없이 늘 같은 문서가 나오게 한다 ---------- */
$$('.print').forEach((b) => b.addEventListener('click', () => print()));
let undoPrint = [];
addEventListener('beforeprint', () => {
  track('print');
  const was = { age: sim.age.value, area: sim.area.value, floor: sim.floor.value };
  const topic = topicBtns.find((b) => b.getAttribute('aria-pressed') === 'true');
  const folded = $$('details:not([open])');
  undoPrint = [
    () => { for (const k in was) sim[k].value = was[k]; drawSim(); },
    () => topic.click(),
    () => { if (runBtns[1].getAttribute('aria-pressed') === 'true') runPipe(); },
    sizeMap,
    () => folded.forEach((d) => { d.open = false; }),
  ];
  sim.age.value = 27; sim.area.value = 50; sim.floor.value = 2; drawSim();
  topicBtns[0].click();
  timers.forEach(clearTimeout);
  allDone();
  // 종이용 지도: 흰 바탕에 고정 크기로 그린다
  cmap.hot = -1;
  sizeMap({ width: 800, height: 806 });
  folded.forEach((d) => { d.open = true; });
});
addEventListener('afterprint', () => { undoPrint.forEach((f) => f()); undoPrint = []; });
// 숨은 상세 화면의 글자는 아직 그려진 적이 없어 글꼴 조각이 없다. 미리 받아 둬야 인쇄본이 깨지지 않는다
addEventListener('load', () => {
  const text = [...new Set(document.body.textContent)].join('');
  document.fonts.load('400 16px "Pretendard Variable"', text).catch(() => {});
});

/* ---------- 시작 ---------- */
syncTheme();
show(findCase());
