{
'use strict';
/* ================= 데이터 ================= */
const RES = ['wood', 'rubber', 'gem'];
const RK = { wood: '목재', rubber: '고무', gem: '보석' };
const RS = { wood: '목', rubber: '고', gem: '보' };
const RCOL = { wood: '#7a4b1e', rubber: '#2e6b34', gem: '#6b3fa0' };
const NATIONS = [
  { id: 'UK', name: '영국', short: '영', color: '#c8102e' },
  { id: 'FR', name: '프랑스', short: '프', color: '#2350c8' },
  { id: 'DE', name: '독일', short: '독', color: '#333333' },
  { id: 'PT', name: '포르투갈', short: '포', color: '#0b8a3e' },
];
const REGIONS = [
  { id: 'N', name: '북아프리카', tint: '#ead7a4' },
  { id: 'W', name: '서아프리카', tint: '#efbf86' },
  { id: 'Q', name: '적도 아프리카', tint: '#b5d39b' },
  { id: 'L', name: '나일 분지', tint: '#e3c86e' },
  { id: 'E', name: '동아프리카', tint: '#cbdcae' },
  { id: 'S', name: '남아프리카', tint: '#d8bf9b' },
];
const REG = Object.fromEntries(REGIONS.map(r => [r.id, r]));
const DEFAULT_CFG = {
  startGold: 30, income: 5,
  price: { wood: 2, rubber: 3, gem: 5 },
  procCost: [4, 7, 10], extCost: [8, 14],
  minRaise: 1, capBase: 2, unownedPassable: false,
};
const ROUNDS = 6;
const PH_ORDER = ['event', 'auction', 'tech', 'negotiate', 'produce', 'transport', 'sale', 'end'];

/* ================= 유틸 ================= */
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = a => a.reduce((x, y) => x + y, 0);
const r1 = x => Math.round(x * 10) / 10;

/* ================= 지도 위상 (map-data.js) ================= */
const HR = MAP.R;
const ADJ = {}, RAIL = {};
MAP.provs.forEach(p => { ADJ[p.id] = []; RAIL[p.id] = []; });
MAP.edges.forEach(([a, b]) => { ADJ[a].push(b); ADJ[b].push(a); });
// 판마다 생성한 철도로 RAIL을 다시 채운다
function setRails(edges) {
  for (const k in RAIL) RAIL[k] = [];
  edges.forEach(([a, b]) => { RAIL[a].push(b); RAIL[b].push(a); });
}
const makeProvs = (cfg, gen) => MAP.provs.map(d => {
  const prod = { ...gen.prod[d.id] };
  return {
    id: d.id, name: d.name, region: d.region, x: d.x, y: d.y, prod, port: gen.ports.has(d.id), coastal: d.coastal, desert: d.desert, owner: null,
    cap: Math.max(3, cfg.capBase + sum(Object.values(prod))),
  };
});
const provByName = name => S.provs.find(p => p.name === name);
const curRegion = () => S.round && S.round <= ROUNDS ? S.order[S.round - 1] : null;
// 지도 공개: 지금 회담까지 열린 구획만 철도·항구·산출량이 보인다
const revealed = reg => !S.preview && S.order.indexOf(reg) < S.round;
const ev = id => S.event && S.event.id === id;
const isPort = pid => P[pid].port || (ev('landing') && P[pid].coastal && P[pid].region === curRegion());
const railBlocked = (a, b) => ev('resistance') && ((S.event.blocked[0] === a && S.event.blocked[1] === b) || (S.event.blocked[0] === b && S.event.blocked[1] === a));
const railNb = q => RAIL[q].filter(nb => !railBlocked(q, nb));
const hexPts = (x, y, r) => [0, 1, 2, 3, 4, 5].map(k => { const a = Math.PI / 180 * (60 * k - 90); return `${r1(x + r * Math.cos(a))},${r1(y + r * Math.sin(a))}`; }).join(' ');

/* ================= 상태 ================= */
let S = null, P = {}, gameId = 0;
const N = id => S.nations.find(n => n.id === id);
const human = () => S.nations.find(n => n.human);
const nm = id => id ? N(id).name : '미소유';
const price = (n, res) => S.cfg.price[res] + n.proc[res] + (res === 'wood' && S.event && S.event.id === 'boom' ? 2 : 0);
const phaseBefore = ph => PH_ORDER.indexOf(S.phase) < PH_ORDER.indexOf(ph);
const avail = n => n.gold - (S.auction && S.auction.high === n.id ? S.auction.bid : 0);

function newGame(cfg, humanId, count, speed, seed) {
  gameId++;
  const gen = MapGen.generate(seed);
  setRails(gen.rails);
  let defs = NATIONS.slice();
  if (count === 3) {
    const drop = humanId === 'PT' ? 'DE' : 'PT';
    defs = defs.filter(d => d.id !== drop);
  }
  S = {
    cfg, speed, round: 0, phase: 'auction',
    order: shuffle(REGIONS.map(r => r.id)),
    nations: defs.map(d => ({
      ...d, human: d.id === humanId, gold: cfg.startGold,
      wh: { wood: 0, rubber: 0, gem: 0 }, ext: { wood: 0, rubber: 0, gem: 0 }, proc: { wood: 0, rubber: 0, gem: 0 },
      aggr: 0.85 + Math.random() * 0.35,
    })),
    provs: makeProvs(cfg, gen), seed, railEdges: gen.rails,
    stocks: {}, rights: [], prodRights: [], chair: 0, auction: null,
    sel: null, viewer: humanId, highlight: [], log: [], stats: [], rightSeq: 1,
    event: null, fashoda: null, deck: shuffle(COMMON_EVENTS.slice()), specialUsed: [],
  };
  S.chair = rnd(S.nations.length);
  P = Object.fromEntries(S.provs.map(p => [p.id, p]));
  $('#log').innerHTML = '';
  render();
  run(gameId);
}

/* ================= 재고 ================= */
function st(pid, nid, res) {
  const a = S.stocks[pid] ??= {};
  const b = a[nid] ??= {};
  return b[res] ??= { old: 0, nw: 0 };
}
function stockList(withProjected) {
  // [{pid,nid,res,qty}]  withProjected: 이번 회담 생산분을 미리 더한다
  const out = [];
  for (const pid in S.stocks) for (const nid in S.stocks[pid]) for (const res of RES) {
    const s = S.stocks[pid][nid][res]; if (!s) continue;
    const q = s.old + s.nw; if (q > 0) out.push({ pid, nid, res, qty: q });
  }
  if (withProjected) for (const pr of projectedProduction()) out.push(pr);
  return out;
}
function prodAmount(p, res) {
  if (!p.owner || !(p.prod[res] > 0)) return 0;
  if (ev('malaria') && S.event.targets.includes(p.id)) return 0;
  const dia = ev('diamond') && res === 'gem' && p.region === 'S' ? 1 : 0;
  return p.prod[res] + N(p.owner).ext[res] + dia;
}
function prodHolder(pid, res) {
  const pr = S.prodRights.find(x => x.prov === pid && x.res === res && x.round === S.round);
  return pr ? pr.buyer : P[pid].owner;
}
function projectedProduction() {
  const out = [];
  for (const p of S.provs) for (const res of RES) {
    const q = prodAmount(p, res); if (q > 0) out.push({ pid: p.id, nid: prodHolder(p.id, res), res, qty: q });
  }
  return out;
}

/* ================= 경로 ================= */
function hasRight(grantor, grantee, pid, extra) {
  const list = extra ? S.rights.concat(extra) : S.rights;
  return list.some(r => r.grantor === grantor && r.grantee === grantee && (r.scope === 'all' || r.scope === pid) && r.until >= S.round);
}
function canUse(nid, pid, extra) {
  const o = P[pid].owner;
  if (!o) return S.cfg.unownedPassable;
  if (o === nid) return true;
  if (S.fashoda === nid && P[pid].region === 'L') return true;
  if (ev('suez') && (S.event.free || S.event.access.includes(nid))) return true;
  return hasRight(o, nid, pid, extra);
}
// 소유·계약으로 갈 수 있는 경로 (없으면 null). okExtra(q): 추가로 통과 가능하다고 가정할 칸
function exportPath(nid, pid, extraRights, okExtra) {
  const ok = q => canUse(nid, q, extraRights) || (okExtra && okExtra(q));
  if (!ok(pid)) return null;
  const prev = { [pid]: null }, queue = [pid];
  while (queue.length) {
    const q = queue.shift();
    if (isPort(q)) { const path = []; let x = q; while (x) { path.unshift(x); x = prev[x]; } return path; }
    for (const nb of railNb(q)) if (!(nb in prev) && ok(nb)) { prev[nb] = q; queue.push(nb); }
  }
  return null;
}
// 권리를 무시한 최단 경로와 막는 칸 (0-1 BFS)
function blockedRoute(nid, pid) {
  const cost = q => canUse(nid, q) ? 0 : 1;
  const dist = { [pid]: cost(pid) }, prev = { [pid]: null }, dq = [pid];
  while (dq.length) {
    const q = dq.shift();
    for (const nb of railNb(q)) {
      const d = dist[q] + cost(nb);
      if (!(nb in dist) || d < dist[nb]) { dist[nb] = d; prev[nb] = q; cost(nb) ? dq.push(nb) : dq.unshift(nb); }
    }
  }
  let best = null;
  for (const q in dist) if (isPort(q) && (best === null || dist[q] < dist[best])) best = q;
  if (!best) return null;
  const path = []; let x = best; while (x) { path.unshift(x); x = prev[x]; }
  return { path, blockers: path.filter(q => !canUse(nid, q)) };
}
function anyRailToPort(pid) { return !!exportPath('__', pid, null, q => revealed(P[q].region)); }

/* ================= 로그와 렌더 ================= */
function log(msg, cls) {
  S.log.push({ msg, cls });
  const li = document.createElement('li');
  li.textContent = msg; if (cls) li.className = cls;
  const ol = $('#log'); ol.appendChild(li); ol.scrollTop = ol.scrollHeight;
}
const resChips = (o, zero) => RES.filter(r => zero || o[r] > 0).map(r => `<span class="r-${r}">${RS[r]}${o[r] || 0}</span>`).join(' ');

function render() {
  if (!S) return;
  renderStatus(); renderSteps(); renderEventBar(); renderRegionBar(); renderInfo(); renderMap(); renderLedger();
}
function renderStatus() {
  const ph = { event: '지도·이벤트 공개', auction: '프로빈스 경매', tech: '기술 업그레이드', negotiate: '협상', produce: '자원 생산', transport: '의무 운송', sale: '판매와 기본 수입', end: '게임 종료' }[S.phase];
  const cur = S.round ? REG[S.order[S.round - 1]].name : '';
  const nxt = S.order[S.round] ? REG[S.order[S.round]].name : '없음';
  $('#status').textContent = S.phase === 'end' ? `게임 종료 · 지도 #${S.seed}` : `제${S.round}회담 · ${cur} · ${ph} · 다음 예고: ${nxt}${S.seed ? ` · 지도 #${S.seed}` : ''}`;
}
const STEPS = [['event', '이벤트'], ['auction', '경매'], ['tech', '기술'], ['negotiate', '협상'], ['produce', '생산'], ['transport', '운송'], ['sale', '판매']];
function renderSteps() {
  const i = PH_ORDER.indexOf(S.phase);
  $('#steps').innerHTML = S.preview ? '' : STEPS.map(([k, l], j) => `<span class="${k === S.phase ? 'cur' : j < i ? 'done' : ''}">${l}</span>`).join('');
}
function renderRegionBar() {
  $('#regionbar').innerHTML = S.order.map((id, i) => {
    const cls = i + 1 === S.round ? 'cur' : i === S.round ? 'next' : i + 1 < S.round ? 'done' : '';
    return `<span class="${cls}">${i + 1}. ${REG[id].name}</span>`;
  }).join('');
}

/* ---------- 지도: 육각형 변, 영토, 확대 ---------- */
const NFILL = { UK: '#f2a7ab', FR: '#aebff3', DE: '#bdbab4', PT: '#a3dbb5' };
// 각 칸의 여섯 변과 그 너머 이웃 (꼭짓점 k는 60k-90도, 변 k는 꼭짓점 k와 k+1 사이)
const SIDES = {};
MAP.provs.forEach(p => {
  const v = k => { const a = Math.PI / 180 * (60 * k - 90); return [p.x + HR * Math.cos(a), p.y + HR * Math.sin(a)]; };
  SIDES[p.id] = [0, 1, 2, 3, 4, 5].map(k => ({ a: v(k), b: v(k + 1), nb: null }));
});
MAP.edges.forEach(([a, b]) => {
  const pa = MAP.provs.find(p => p.id === a), pb = MAP.provs.find(p => p.id === b);
  const ang = Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180 / Math.PI;
  const k = ((Math.round((ang + 60) / 60) % 6) + 6) % 6;
  SIDES[a][k].nb = b; SIDES[b][(k + 3) % 6].nb = a;
});
const seg = (p, s, inset, attrs) => {
  const f = (HR - inset) / HR, x = q => r1(p.x + (q[0] - p.x) * f), y = q => r1(p.y + (q[1] - p.y) * f);
  return `<line x1="${x(s.a)}" y1="${y(s.a)}" x2="${x(s.b)}" y2="${y(s.b)}" ${attrs}/>`;
};
let view = MAP.view.slice();
function applyView() { $('#map').setAttribute('viewBox', view.map(r1).join(' ')); }
function zoomAt(f, cx, cy) {
  const [, , W0, H0] = MAP.view;
  const w = Math.max(W0 / 5, Math.min(W0, view[2] * f)), h = w * H0 / W0;
  if (cx === undefined) { cx = view[0] + view[2] / 2; cy = view[1] + view[3] / 2; }
  const rx = (cx - view[0]) / view[2], ry = (cy - view[1]) / view[3];
  view = [cx - rx * w, cy - ry * h, w, h]; clampView(); applyView();
}
function clampView() {
  const [X, Y, W0, H0] = MAP.view;
  view[0] = Math.max(X - view[2] * 0.2, Math.min(X + W0 - view[2] * 0.8, view[0]));
  view[1] = Math.max(Y - view[3] * 0.2, Math.min(Y + H0 - view[3] * 0.8, view[1]));
}
function focusRegion(reg) {
  const ps = S.provs.filter(p => p.region === reg);
  const [, , W0, H0] = MAP.view;
  const x0 = Math.min(...ps.map(p => p.x)) - HR * 2.2, x1 = Math.max(...ps.map(p => p.x)) + HR * 2.2;
  const y0 = Math.min(...ps.map(p => p.y)) - HR * 2.2, y1 = Math.max(...ps.map(p => p.y)) + HR * 2.2;
  let w = Math.max(x1 - x0, (y1 - y0) * W0 / H0, W0 / 2.6); w = Math.min(w, W0);
  const h = w * H0 / W0;
  view = [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h]; clampView(); applyView();
}
function svgPoint(e) {
  const svg = $('#map'), pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}
// 같은 나라의 이웃 칸끼리 묶은 영토 덩어리
function territories() {
  const seen = new Set(), out = [];
  for (const p of S.provs) {
    if (!p.owner || seen.has(p.id)) continue;
    const comp = [], st = [p.id]; seen.add(p.id);
    while (st.length) { const q = st.pop(); comp.push(q); for (const nb of ADJ[q]) if (!seen.has(nb) && P[nb].owner === p.owner) { seen.add(nb); st.push(nb); } }
    out.push({ owner: p.owner, ids: comp });
  }
  return out;
}

function renderMap() {
  const svg = $('#map');
  applyView();
  const [vx, vy, vw, vh] = MAP.view;
  const curReg = S.round && S.phase !== 'end' ? S.order[S.round - 1] : null;
  const A = S.auction;
  let cells = '', grid = '', regionL = '', terr = '', focus = '', rails = '', labels = '', names = '';
  for (const p of S.provs) {
    const dim = curReg && p.region !== curReg && !p.owner;
    const fog = !revealed(p.region);
    const fill = p.owner ? NFILL[p.owner] : fog ? '#b9b1a1' : REG[p.region].tint;
    cells += `<polygon class="cell" data-id="${p.id}" points="${hexPts(p.x, p.y, HR + 0.7)}" fill="${fill}" fill-opacity="${dim ? 0.45 : 1}"/>`;
    SIDES[p.id].forEach((sd, k) => {
      const q = sd.nb ? P[sd.nb] : null;
      if (q && k < 3) {
        // 같은 나라 영토 안쪽에는 선을 긋지 않는다
        if (p.owner && p.owner === q.owner) { if (p.region !== q.region) regionL += seg(p, sd, 0, 'stroke="#3d2f20" stroke-opacity=".35" stroke-width="1" stroke-dasharray="3 3"'); }
        else if (p.owner && q.owner) grid += seg(p, sd, 0, 'stroke="#2b2118" stroke-width="1.6"');
        else if (p.region !== q.region) regionL += seg(p, sd, 0, 'stroke="#3d2f20" stroke-width="1.8"');
        else if (!p.owner && !q.owner) grid += seg(p, sd, 0, 'stroke="#3d2f20" stroke-opacity=".28" stroke-width=".8"');
        else grid += seg(p, sd, 0, 'stroke="#3d2f20" stroke-opacity=".5" stroke-width="1"');
      }
      // 영토 테두리: 이웃이 다른 주인(또는 바다)일 때 안쪽으로 국가색 띠
      if (p.owner && (!q || q.owner !== p.owner)) terr += seg(p, sd, 2.2, `stroke="${N(p.owner).color}" stroke-width="4" stroke-linecap="round"`);
      // 현재 구획 윤곽
      if (curReg && p.region === curReg && (!q || q.region !== curReg)) focus += seg(p, sd, 0, 'stroke="#ffd23f" stroke-width="3.2" stroke-linecap="round"');
    });
  }
  // 철도: 칸 중심끼리 잇는 노선
  let ties = '', lines = '';
  let blockedMark = '';
  for (const [a, b] of S.railEdges || []) {
    const pa = P[a], pb = P[b];
    if (!revealed(pa.region) && !revealed(pb.region)) continue;
    if (railBlocked(a, b)) {
      const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
      blockedMark += `<line x1="${pa.x}" y1="${pa.y}" x2="${pb.x}" y2="${pb.y}" stroke="#c62828" stroke-width="3" stroke-dasharray="4 3" pointer-events="none"/><path d="M${mx - 6},${my - 6}L${mx + 6},${my + 6}M${mx + 6},${my - 6}L${mx - 6},${my + 6}" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M${mx - 6},${my - 6}L${mx + 6},${my + 6}M${mx + 6},${my - 6}L${mx - 6},${my + 6}" stroke="#c62828" stroke-width="3.2" stroke-linecap="round" pointer-events="none"/>`;
      continue;
    }
    ties += `M${pa.x},${pa.y}L${pb.x},${pb.y}`;
  }
  rails = `<path d="${ties}" stroke="#fffaf0" stroke-opacity=".75" stroke-width="7" stroke-linecap="round" fill="none" pointer-events="none"/>
    <path d="${ties}" stroke="#3b2a19" stroke-width="5" stroke-dasharray="1.2 3.2" fill="none" pointer-events="none"/>
    <path d="${ties}" stroke="#3b2a19" stroke-width="1.6" stroke-linecap="round" fill="none" pointer-events="none"/>`;
  for (const p of S.provs) if (RAIL[p.id].length && revealed(p.region)) lines += `<circle cx="${p.x}" cy="${p.y}" r="2.6" fill="#3b2a19" pointer-events="none"/>`;
  rails += lines + blockedMark;
  // 영토 이름 (3칸 이상 덩어리)
  for (const t of territories()) {
    if (t.ids.length < 3) continue;
    const cx = sum(t.ids.map(i => P[i].x)) / t.ids.length, cy = sum(t.ids.map(i => P[i].y)) / t.ids.length;
    const fs = Math.min(34, 9 + Math.sqrt(t.ids.length) * 5);
    names += `<text x="${r1(cx)}" y="${r1(cy + fs * 0.35)}" text-anchor="middle" font-size="${r1(fs)}" font-weight="700" fill="${N(t.owner).color}" fill-opacity=".28" letter-spacing="2" pointer-events="none">${N(t.owner).name}</text>`;
  }
  let hl = '';
  if (S.highlight.length > 1) {
    const pts = S.highlight.map(id => `${P[id].x},${P[id].y}`).join(' ');
    hl = `<polyline points="${pts}" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".9" pointer-events="none"/><polyline points="${pts}" fill="none" stroke="${S.hlColor || '#f0b400'}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
  }
  for (const p of S.provs) {
    const t = (y, size, fill, body, w = 700) => `<text x="${p.x}" y="${r1(y)}" text-anchor="middle" font-size="${size}" font-weight="${w}" fill="${fill}" stroke="#fffaf3" stroke-width="2.6" paint-order="stroke" pointer-events="none">${body}</text>`;
    if (!revealed(p.region)) { labels += t(p.y + 3, 9, '#5f584c', esc(p.name.length > 6 ? p.name.slice(0, 6) + '…' : p.name), 500); continue; }
    labels += t(p.y - 2, 9.5, '#1d1a16', esc(p.name.length > 6 ? p.name.slice(0, 6) + '…' : p.name));
    if (ev('malaria') && S.event.targets.includes(p.id)) labels += `<g transform="translate(${r1(p.x - 15)},${r1(p.y - 17)})" pointer-events="none"><circle r="6.5" fill="#c62828" stroke="#fff" stroke-width="1"/><path d="M0 -3.5v7M-3.5 0h7" stroke="#fff" stroke-width="2"/></g>`;
    if (!p.port && isPort(p.id)) labels += `<g transform="translate(${r1(p.x)},${r1(p.y - 17)})" pointer-events="none"><circle r="6.2" fill="#e07b00" stroke="#fff" stroke-width="1"/><path d="M0 -3.6v7M-2.4 -1.4h4.8M-3.2 1.3q3.2 3.8 6.4 0" stroke="#fff" stroke-width="1.15" fill="none" stroke-linecap="round"/></g>`;
    const pr = RES.filter(r => p.prod[r] > 0);
    labels += pr.length ? t(p.y + 10.5, 10.5, '#1d1a16', pr.map(r => `<tspan fill="${RCOL[r]}">${RS[r]}${p.prod[r]}${r === 'gem' && ev('diamond') && p.region === 'S' ? '+1' : ''}</tspan>`).join(' ')) : (p.desert ? t(p.y + 10, 8, '#7a6c57', '사막', 500) : '');
    if (p.port) labels += `<g transform="translate(${r1(p.x)},${r1(p.y - 17)})" pointer-events="none"><circle r="6.2" fill="#123a52" stroke="#fff" stroke-width="1"/><path d="M0 -3.6v7M-2.4 -1.4h4.8M-3.2 1.3q3.2 3.8 6.4 0" stroke="#fff" stroke-width="1.15" fill="none" stroke-linecap="round"/></g>`;
    const sp = S.stocks[p.id];
    if (sp) {
      const parts = [];
      for (const nid in sp) { const tt = sum(RES.map(r => sp[nid][r] ? sp[nid][r].old + sp[nid][r].nw : 0)); if (tt) parts.push(`${N(nid).short}${tt}`); }
      if (parts.length) labels += `<g pointer-events="none"><rect x="${r1(p.x - 16)}" y="${r1(p.y + 15)}" width="32" height="10" rx="5" fill="#8a1f10"/><text x="${p.x}" y="${r1(p.y + 22.5)}" text-anchor="middle" font-size="7.5" font-weight="700" fill="#fff">${parts.join('·')}</text></g>`;
    }
  }
  let auc = '';
  if (A) {
    for (const id of A.bundle) { const p = P[id]; auc += `<polygon class="pulse" points="${hexPts(p.x, p.y, HR - 1.8)}" fill="#e2462f" fill-opacity=".14" stroke="#e2462f" stroke-width="4" pointer-events="none"/>`; }
    for (const id of A.cands || []) { const p = P[id]; auc += `<polygon points="${hexPts(p.x, p.y, HR - 5)}" fill="none" stroke="#e2462f" stroke-width="2.4" stroke-dasharray="5 4" pointer-events="none"/>`; }
  }
  let sel = '';
  if (S.sel) { const p = P[S.sel]; sel = `<polygon points="${hexPts(p.x, p.y, HR - 1)}" fill="none" stroke="#111" stroke-width="5" pointer-events="none"/><polygon points="${hexPts(p.x, p.y, HR - 1)}" fill="none" stroke="#ffd23f" stroke-width="2.6" pointer-events="none"/>`; }
  svg.innerHTML = `<defs><clipPath id="land"><path d="${MAP.outline}"/></clipPath></defs>
    <rect x="${vx - vw}" y="${vy - vh}" width="${vw * 3}" height="${vh * 3}" fill="#123a52"/>
    <path d="${MAP.outline}" fill="#d9ccb0" stroke="#2a5a75" stroke-width="10" stroke-linejoin="round"/>
    <g clip-path="url(#land)">${cells}${grid}${regionL}${terr}${focus}</g>
    <path d="${MAP.outline}" fill="none" stroke="#f1ead9" stroke-width="1.6" stroke-linejoin="round" pointer-events="none"/>
    ${names}${rails}${hl}${labels}${auc}${sel}`;
}

function renderLedger() {
  $('#ledger').innerHTML = S.nations.map(n => {
    const provs = S.provs.filter(p => p.owner === n.id);
    const esc_ = S.auction && S.auction.high === n.id ? ` <span class="muted" style="font-size:13px">(입찰 묶임 ${S.auction.bid})</span>` : '';
    const rights = S.rights.filter(r => r.grantee === n.id && r.until >= S.round).map(r => `<span class="chip">${N(r.grantor).short}→${n.short} ${r.scope === 'all' ? '전역' : esc(P[r.scope].name)} ~${r.until}회담</span>`).join('');
    const tech = RES.filter(r => n.ext[r] || n.proc[r]).map(r => `<span class="chip">${RK[r]} 채취${n.ext[r]}·가공${n.proc[r]}</span>`).join('');
    return `<div class="nation ${n.human ? 'me' : ''}" style="--c:${n.color};--f:${NFILL[n.id]}">
      <div class="nm"><span>${n.name}${n.human ? ' (나)' : ''}</span>${S.chair !== null && S.nations[S.chair] === n && S.phase === 'auction' ? '<span class="chip">의장</span>' : ''}</div>
      <div class="gold num">${n.gold}<span style="font-size:14px"> 골드</span>${esc_}</div>
      <div>창고 ${resChips(n.wh, true)}</div>
      <div class="muted">프로빈스 ${provs.length} · 항구 ${provs.filter(p => p.port).length}</div>
      <div>회담당 생산 ${(() => { const o = { wood: 0, rubber: 0, gem: 0 }; provs.forEach(p => RES.forEach(r => o[r] += prodAmount(p, r))); return resChips(o, true); })()}</div>
      <div class="chips">${tech}${rights}</div>
    </div>`;
  }).join('');
}

function renderInfo() {
  const box = $('#info');
  if (!S.sel) { box.hidden = true; box.innerHTML = ''; S.highlight = []; return; }
  box.hidden = false;
  if (!revealed(P[S.sel].region)) {
    S.highlight = [];
    box.innerHTML = `<button type="button" class="small close" id="infoX">닫기</button><h3>${esc(P[S.sel].name)} <span class="muted" style="font-size:14px;font-weight:400">${REG[P[S.sel].region].name}</span></h3><p class="muted">아직 공개되지 않은 구획입니다. 이 구획의 회담이 시작될 때 철도·항구·산출량이 공개됩니다.</p>`;
    $('#infoX').onclick = () => { S.sel = null; render(); };
    return;
  }
  const p = P[S.sel];
  const sp = S.stocks[p.id] || {};
  const stocks = Object.keys(sp).map(nid => {
    const t = RES.filter(r => sp[nid][r] && sp[nid][r].old + sp[nid][r].nw > 0).map(r => `<span class="r-${r}">${RK[r]} ${sp[nid][r].old + sp[nid][r].nw}</span>`).join(' ');
    return t ? `${N(nid).name}: ${t}` : '';
  }).filter(Boolean).join(' / ') || '없음';
  const v = N(S.viewer);
  let route;
  const path = exportPath(v.id, p.id);
  if (path) { route = `<b style="color:#2e7d32">수출 가능</b> — ${path.map(id => esc(P[id].name)).join(' → ')}`; S.highlight = path; S.hlColor = '#ffd23f'; }
  else {
    const b = blockedRoute(v.id, p.id);
    if (!b) { route = '<b style="color:#c62828">철도로 닿는 항구가 없음</b>'; S.highlight = []; }
    else {
      const need = [...new Set(b.blockers.map(q => P[q].owner ? `${nm(P[q].owner)} 통행권(${P[q].name})` : `미소유 ${P[q].name}`))];
      route = `<b style="color:#c62828">막힘</b> — 최단 경로 ${b.path.map(id => esc(P[id].name)).join(' → ')}<br>필요: ${esc(need.join(', '))}`;
      S.highlight = b.path; S.hlColor = '#ff7a59';
    }
  }
  const opts = S.nations.map(n => `<option value="${n.id}" ${n.id === v.id ? 'selected' : ''}>${n.name}</option>`).join('');
  box.innerHTML = `<button type="button" class="small close" id="infoX" aria-label="닫기">닫기</button><h3>${esc(p.name)} <span class="muted" style="font-size:14px;font-weight:400">${REG[p.region].name}</span></h3>
    <div class="row"><span>소유: <b>${nm(p.owner)}</b></span><span>생산: ${RES.filter(r => p.prod[r]).map(r => `<span class="r-${r}">${RK[r]} ${p.prod[r]}</span>`).join(' ') || '없음'}</span><span>자원별 보관 한도 ${p.cap}</span>${p.port ? '<span>항구 있음</span>' : ''}</div>
    <div>철도: ${RAIL[p.id].map(id => esc(P[id].name)).join(', ') || '없음'}</div>
    <div>산지 재고: ${stocks}</div>
    <div style="margin-top:6px">수출 경로 보기 국가 <select id="viewer">${opts}</select></div>
    <div>${route}</div>`;
  $('#viewer').onchange = e => { S.viewer = e.target.value; render(); };
  $('#infoX').onclick = () => { S.sel = null; render(); };
}

{
  const svg = $('#map'), tip = $('#tip');
  let drag = null, moved = false;
  svg.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, v: view.slice() }; moved = false; });
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true; tip.hidden = true;
    const k = drag.v[2] / svg.clientWidth;
    view = [drag.v[0] - dx * k, drag.v[1] - dy * k, drag.v[2], drag.v[3]]; clampView(); applyView();
  });
  window.addEventListener('pointerup', () => { drag = null; });
  svg.addEventListener('wheel', e => { e.preventDefault(); const p = svgPoint(e); zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, p.x, p.y); }, { passive: false });
  svg.addEventListener('click', e => {
    if (moved) { moved = false; return; }
    const id = e.target.dataset && e.target.dataset.id;
    if (!id || !S) return;
    if (S.pickHandler && S.pickHandler(id)) return;
    S.sel = S.sel === id ? null : id;
    render();
  });
  svg.addEventListener('pointermove', e => {
    const id = e.target.dataset && e.target.dataset.id;
    if (!id || drag || !S) { tip.hidden = true; return; }
    const p = P[id];
    const prod = !revealed(p.region) ? '미공개 구획' : RES.filter(r => p.prod[r]).map(r => `<span class="r-${r}">${RK[r]} ${p.prod[r]}</span>`).join(' ') || (p.desert ? '사막' : '생산 없음');
    tip.innerHTML = `<b>${esc(p.name)}</b> <span class="muted">${REG[p.region].name}</span><br>${p.owner ? `<span style="color:${N(p.owner).color};font-weight:700">${nm(p.owner)}</span>` : '미소유'} · ${prod}${revealed(p.region) && isPort(p.id) ? ' · 항구' : ''}`;
    const box = $('.mapwrap').getBoundingClientRect();
    tip.style.left = Math.min(e.clientX - box.left + 14, box.width - 200) + 'px';
    tip.style.top = (e.clientY - box.top + 14) + 'px';
    tip.hidden = false;
  });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; });
  $('#zin').onclick = () => zoomAt(1 / 1.35);
  $('#zout').onclick = () => zoomAt(1.35);
  $('#zall').onclick = () => { view = MAP.view.slice(); applyView(); };
  $('#zreg').onclick = () => { if (S && S.round) focusRegion(S.order[Math.min(S.round, ROUNDS) - 1]); };
}

/* ================= 대기와 모달 ================= */
function watch(msg, title = '프로빈스 경매') { setAction(`<h2>${title}</h2><p>${msg}</p><p class="muted">AI 차례입니다. 거래는 상단 [거래]에서 언제든 열 수 있습니다.</p>`); }
function setAction(html) { $('#action').innerHTML = html; }
function waitAction(html, bind) {
  return new Promise(res => { setAction(html); bind(res); });
}
function openModal(html) { $('#modalBody').innerHTML = html; $('#modal').hidden = false; }
function closeModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; }
async function askModal(html, buttons) {
  while (!$('#modal').hidden) await sleep(250); // 거래창 등이 열려 있으면 닫힐 때까지 기다린다
  return new Promise(res => {
    openModal(html + `<div class="btnrow" style="margin-top:14px">${buttons.map((b, i) => `<button type="button" data-i="${i}" class="${b.primary ? 'primary' : ''}">${b.label}</button>`).join('')}</div>`);
    $('#modalBody').querySelectorAll('[data-i]').forEach(btn => btn.onclick = () => { closeModal(); res(buttons[+btn.dataset.i].value); });
  });
}
const pause = () => sleep(S.speed);
class Abort extends Error {}
function alive(id) { if (id !== gameId) throw new Abort(); }

/* ================= 게임 진행 ================= */
async function run(id) {
  try {
    for (S.round = 1; S.round <= ROUNDS; S.round++) {
      const t0 = Date.now();
      const reg = S.order[S.round - 1];
      const stat = { round: S.round, region: REG[reg].name, auctions: 0, goldAfter: {}, stuck: {}, discarded: {}, sold: {} };
      S.nations.forEach(n => { stat.stuck[n.id] = 0; stat.discarded[n.id] = 0; stat.sold[n.id] = 0; });
      S.stats.push(stat);
      log(`제${S.round}회담 · ${REG[reg].name} (다음: ${S.order[S.round] ? REG[S.order[S.round]].name : '없음'})`, 'h');
      S.phase = 'event'; focusRegion(reg); render();
      log(`지도 공개: ${REG[reg].name}의 철도·항구·산출량`);
      await eventPhase(stat, id);
      S.phase = 'auction'; render();
      await auctionPhase(stat, id);
      afterAuctionEvents();
      S.nations.forEach(n => { stat.goldAfter[n.id] = n.gold; });
      S.phase = 'tech'; render(); await techPhase(id);
      S.phase = 'negotiate'; render(); await negotiatePhase(id);
      S.phase = 'produce'; produce(); render();
      S.phase = 'transport'; const rep = transport(stat); render(); await showTransport(rep, id);
      S.phase = 'sale'; render(); await salePhase(stat, id);
      endOfRoundEvents();
      stat.ms = Date.now() - t0;
      S.rights = S.rights.filter(r => r.until > S.round);
      S.event = null;
      render();
    }
    S.round = ROUNDS; S.phase = 'end'; render(); endGame();
  } catch (e) { if (!(e instanceof Abort)) { console.error(e); setAction(`<h2>오류</h2><p>${esc(e.message)}</p>`); } }
}

/* ---------- 경매 ---------- */
async function auctionPhase(stat, id) {
  const reg = S.order[S.round - 1];
  while (true) {
    const pool = S.provs.filter(p => p.region === reg && !p.owner);
    if (!pool.length) break;
    const chair = S.nations[S.chair];
    const rev = pool[rnd(pool.length)];
    S.auction = { rev: rev.id, bundle: [rev.id], high: null, bid: 0, chair: chair.id, cands: [] };
    S.sel = rev.id;
    watch(`의장 ${chair.name}이(가) <b>${esc(rev.name)}</b>을(를) 공개했습니다.`);
    log(`의장 ${chair.name}: ${rev.name} 공개`);
    render(); await pause(); alive(id);
    const cands = ADJ[rev.id].filter(q => P[q].region === reg && !P[q].owner);
    let add = null;
    if (cands.length) {
      S.auction.cands = cands; render();
      add = chair.human ? await humanBundle(rev, cands) : aiBundle(chair, rev, cands);
      alive(id);
      S.auction.cands = [];
    }
    if (add) { S.auction.bundle.push(add); log(`  ${P[add].name}을(를) 묶어 함께 경매`); }
    render();
    await bidding(id);
    const A = S.auction;
    const winner = A.high ? N(A.high) : chair;
    const names = A.bundle.map(q => P[q].name).join('+');
    if (A.high) { winner.gold -= A.bid; log(`  ${winner.name} 낙찰: ${names} (${A.bid}골드)`); }
    else log(`  입찰 없음 → 의장 ${chair.name}이(가) 무료로 획득: ${names}`);
    A.bundle.forEach(q => { P[q].owner = winner.id; });
    stat.auctions++;
    S.auction = null; S.chair = (S.chair + 1) % S.nations.length;
    render(); await pause(); alive(id);
  }
  S.sel = null;
}

function humanBundle(rev, cands) {
  return new Promise(res => {
    const done = v => { S.pickHandler = null; res(v); };
    S.pickHandler = pid => { if (cands.includes(pid)) { done(pid); return true; } return false; };
    setAction(`<h2>당신이 의장입니다</h2>
      <p><b>${esc(rev.name)}</b>이(가) 공개되었습니다. 단독으로 내놓거나, 변을 공유하는 미소유 프로빈스 하나를 붙일 수 있습니다. 지도의 점선 칸을 눌러도 됩니다.</p>
      <div class="btnrow"><button type="button" class="primary" id="solo">단독 경매</button>
      ${cands.map(c => `<button type="button" data-c="${c}">+ ${esc(P[c].name)} (${RES.filter(r => P[c].prod[r]).map(r => RS[r] + P[c].prod[r]).join(' ') || '생산 없음'}${P[c].port ? ', 항구' : ''})</button>`).join('')}</div>`);
    $('#solo').onclick = () => done(null);
    $('#action').querySelectorAll('[data-c]').forEach(b => b.onclick = () => done(b.dataset.c));
  });
}

async function bidding(id) {
  const A = S.auction, n = S.nations.length;
  const active = new Set(S.nations.map(x => x.id).filter(x => !(A.exclude || []).includes(x)));
  let i = (S.chair + 1) % n;
  while (true) {
    if (active.size === 0) break;
    if (active.size === 1 && A.high && active.has(A.high)) break;
    const p = S.nations[i % n]; i++;
    if (!active.has(p.id) || p.id === A.high) continue;
    if (!p.human) watch(`${bundleSummary(A.bundle)}<br>현재 최고 <b>${A.bid}골드</b> (${A.high ? nm(A.high) : '입찰 없음'}) · ${p.name} 차례`);
    const d = p.human ? await humanBid(p, active) : aiBid(p);
    alive(id);
    if (d === null) { active.delete(p.id); log(`  ${p.name} 포기`); }
    else { A.bid = d; A.high = p.id; log(`  ${p.name} ${d}골드`); }
    render();
    if (!p.human) await sleep(S.speed * 0.7);
    alive(id);
  }
}

function bundleSummary(bundle) {
  const prod = { wood: 0, rubber: 0, gem: 0 };
  bundle.forEach(q => RES.forEach(r => prod[r] += P[q].prod[r] || 0));
  const ports = bundle.filter(q => P[q].port).length;
  return `${bundle.map(q => esc(P[q].name)).join(' + ')} — 생산 ${resChips(prod) || '없음'}${ports ? ` · 항구 ${ports}` : ''}`;
}

function humanBid(me, active) {
  const A = S.auction;
  const min = A.bid + S.cfg.minRaise;
  const max = avail(me);
  const rem = ROUNDS - S.round + 1;
  const myVal = r1(provValue(me, A.bundle, true));
  return waitAction(`<h2>입찰 차례</h2>
    <p>${bundleSummary(A.bundle)}</p>
    <div class="bidbox"><div><div class="muted">현재 최고</div><div class="bigbid num">${A.bid}<span style="font-size:16px"> 골드</span></div><div class="muted">${A.high ? nm(A.high) : '입찰 없음'}</div></div>
    <div class="muted" style="font-size:13.5px">남은 회담 ${rem}회 · 내 기준 예상 가치 약 ${myVal}골드<br>남은 참가: ${[...active].map(nm).join(', ')}</div></div>
    ${max >= min ? `<div class="btnrow">
      <button type="button" class="primary" data-b="${min}">${min} 입찰</button>
      ${[2, 5].map(k => min + k - 1 <= max ? `<button type="button" data-b="${min + k - 1}">${min + k - 1}</button>` : '').join('')}
      <input type="number" id="bidv" min="${min}" max="${max}" value="${min}" aria-label="입찰액"><button type="button" id="bidgo">직접 입찰</button>
    </div>` : `<p class="muted">가용 골드(${max})가 최소 호가(${min})보다 적습니다.</p>`}
    <div class="btnrow"><button type="button" id="pass">포기</button><span class="muted">가용 ${max}골드 · 거래는 언제든 상단 [거래]</span></div>`,
    res => {
      $('#action').querySelectorAll('[data-b]').forEach(b => b.onclick = () => res(+b.dataset.b));
      const go = $('#bidgo'); if (go) go.onclick = () => { const v = Math.floor(+$('#bidv').value); if (v >= min && v <= avail(me)) res(v); else $('#bidv').focus(); };
      $('#pass').onclick = () => res(null);
    });
}

/* ---------- 기술 ---------- */
function techCost(n, kind, res) {
  const lv = n[kind][res], arr = kind === 'ext' ? S.cfg.extCost : S.cfg.procCost;
  return lv < arr.length ? arr[lv] : null;
}
function buyTech(n, kind, res) {
  const c = techCost(n, kind, res);
  if (c === null || avail(n) < c) return false;
  n.gold -= c; n[kind][res]++;
  log(`  ${n.name}: ${RK[res]} ${kind === 'ext' ? '채취' : '가공'} ${n[kind][res]}단계 (${c}골드)`);
  return true;
}
async function techPhase(id) {
  for (const n of S.nations) if (!n.human) aiTech(n);
  render();
  const me = human();
  await new Promise(res => {
    const draw = () => {
      setAction(`<h2>기술 업그레이드</h2>
        <p>채취: 그 자원을 생산하는 내 프로빈스마다 회담당 +1. 가공: 판매 단가 +1골드. 이번 회담부터 적용됩니다.</p>
        <div class="scroll"><table><thead><tr><th>자원</th><th class="n">단가</th><th>채취</th><th>가공</th></tr></thead><tbody>
        ${RES.map(r => {
          const ce = techCost(me, 'ext', r), cp = techCost(me, 'proc', r);
          return `<tr><td class="r-${r}">${RK[r]}</td><td class="n">${price(me, r)}</td>
          <td>${me.ext[r]}단계 ${ce === null ? '<span class="muted">최대</span>' : `<button type="button" class="small" data-k="ext" data-r="${r}" ${avail(me) < ce ? 'disabled' : ''}>+1 (${ce})</button>`}</td>
          <td>${me.proc[r]}단계 ${cp === null ? '<span class="muted">최대</span>' : `<button type="button" class="small" data-k="proc" data-r="${r}" ${avail(me) < cp ? 'disabled' : ''}>+1 (${cp})</button>`}</td></tr>`;
        }).join('')}</tbody></table></div>
        <div class="btnrow"><button type="button" class="primary" id="tdone">완료</button><span class="muted">보유 ${me.gold}골드</span></div>`);
      $('#action').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { buyTech(me, b.dataset.k, b.dataset.r); render(); draw(); });
      $('#tdone').onclick = res;
    };
    draw();
  });
  alive(id);
}

/* ---------- 협상 ---------- */
async function negotiatePhase(id) {
  watch('AI 국가들이 통행권을 협상하고 있습니다.', '협상');
  const me = human();
  if (ev('suez') && !S.event.free && S.event.owner) {
    for (const o of S.nations) if (!o.human && !S.event.access.includes(o.id) && avail(o) >= 5) {
      const { freed } = blockedEntries(o, null, q => !!P[q].owner);
      if (freed >= 6) buySuez(o);
    }
  }
  const ais = shuffle(S.nations.filter(n => !n.human));
  for (const o of ais) {
    const plan = aiPassagePlan(o);
    if (!plan) continue;
    const order = plan.subset.slice().sort((a, b) => (N(b).human ? 1 : 0) - (N(a).human ? 1 : 0));
    for (const gid of order) {
      const g = N(gid);
      if (hasRight(gid, o.id, '__all')) continue;
      const share = plan.value / plan.subset.length;
      let offer = Math.max(1, Math.round(share * 0.3));
      const maxPay = Math.max(1, Math.floor(share * 0.65));
      let ok = false;
      if (g.human) {
        for (let attempt = 0; attempt < 2 && !ok; attempt++) {
          if (avail(o) < offer) break;
          ok = await askModal(`<h2>${o.name}의 ${attempt ? '재제안' : '제안'}</h2>
            <p>${o.name}이(가) <b>이번 회담 동안 당신의 전 영토 철도·항구 통행권</b>을 <b>${offer}골드</b>에 사고 싶어 합니다.</p>
            <p class="muted">${o.name}이(가) 이 경로로 내보내려는 자원 가치는 약 ${r1(plan.value)}골드입니다${plan.subset.length > 1 ? ` (다른 국가의 통행권도 함께 필요: ${plan.subset.filter(x => x !== gid).map(nm).join(', ')})` : ''}.</p>`,
            [{ label: '수락', value: true, primary: true }, { label: '거절', value: false }]);
          alive(id);
          if (!ok) {
            log(`  당신이 ${o.name}의 통행권 요청(${offer}골드)을 거절`, 'bad');
            const nxt = Math.round(offer * 1.6 + 1);
            if (nxt > maxPay) break;
            offer = nxt;
          }
        }
      } else {
        const ask = aiAsk(g, o, share);
        if (ask === null) { log(`  ${g.name}이(가) ${o.name}의 통행 요청을 거절`, 'bad'); }
        else { if (ask > offer && ask <= maxPay) offer = ask; ok = offer >= ask && avail(o) >= offer; if (!ok) log(`  ${o.name}–${g.name} 통행 협상 결렬 (요구 ${ask})`, 'bad'); }
      }
      if (ok) {
        o.gold -= offer; g.gold += offer;
        S.rights.push({ id: S.rightSeq++, grantor: gid, grantee: o.id, scope: 'all', until: S.round });
        log(`  계약: ${g.name} → ${o.name} 전역 통행권 (이번 회담) ${offer}골드`);
      }
      render(); await sleep(S.speed * 0.6); alive(id);
    }
  }
  // 플레이어 차례
  const myBlocked = blockedSummary(me);
  await waitAction(`<h2>협상 · 생산과 운송 전</h2>
    <p>지금 운송하면 수출이 막히는 내 자원: ${myBlocked || '없음'}</p>
    <p class="muted">통행권·생산권·자원·골드를 AI와 거래할 수 있습니다. 막힌 프로빈스를 지도에서 누르면 필요한 통행권이 보입니다.</p>
    <div class="btnrow"><button type="button" id="ntrade">거래 열기</button><button type="button" class="primary" id="ngo">생산 및 운송 진행</button></div>`,
    res => { $('#ntrade').onclick = () => openTrade(); $('#ngo').onclick = res; });
  alive(id);
}
function blockedSummary(n) {
  const list = stockList(phaseBefore('produce')).filter(s => s.nid === n.id);
  const by = {};
  list.forEach(s => { if (!exportPath(n.id, s.pid)) { by[s.pid] ??= { wood: 0, rubber: 0, gem: 0 }; by[s.pid][s.res] += s.qty; } });
  return Object.keys(by).map(pid => `${esc(P[pid].name)}(${resChips(by[pid])})`).join(', ');
}

/* ---------- 생산·운송 ---------- */
function produce() {
  let total = 0;
  for (const pr of projectedProduction()) { st(pr.pid, pr.nid, pr.res).nw += pr.qty; total += pr.qty; }
  log(`자원 생산: 총 ${total}개`);
}
function transport(stat) {
  const rows = {};
  const row = (pid, nid) => rows[pid + '|' + nid] ??= { pid, nid, shipped: { wood: 0, rubber: 0, gem: 0 }, stuck: { wood: 0, rubber: 0, gem: 0 }, lost: { wood: 0, rubber: 0, gem: 0 }, path: null };
  for (const pid in S.stocks) for (const nid in S.stocks[pid]) {
    const path = exportPath(nid, pid);
    for (const res of RES) {
      const s = S.stocks[pid][nid][res]; if (!s) continue;
      const q = s.old + s.nw; if (!q) continue;
      const rw = row(pid, nid); rw.path = path;
      if (path) { N(nid).wh[res] += q; s.old = 0; s.nw = 0; rw.shipped[res] += q; }
    }
  }
  // 보관 한도: 신규 생산분부터, 생산권 구매자 몫 먼저 폐기
  for (const pid in S.stocks) {
    const p = P[pid];
    for (const res of RES) {
      const hs = Object.keys(S.stocks[pid]).filter(nid => S.stocks[pid][nid][res]);
      let over = sum(hs.map(nid => S.stocks[pid][nid][res].old + S.stocks[pid][nid][res].nw)) - p.cap;
      if (over <= 0) continue;
      const order = hs.slice().sort((a, b) => (a === p.owner) - (b === p.owner));
      for (const key of ['nw', 'old']) for (const nid of order) {
        if (over <= 0) break;
        const s = S.stocks[pid][nid][res]; const d = Math.min(s[key], over);
        if (d > 0) { s[key] -= d; over -= d; row(pid, nid).lost[res] += d; }
      }
    }
  }
  for (const pid in S.stocks) for (const nid in S.stocks[pid]) for (const res of RES) {
    const s = S.stocks[pid][nid][res]; if (!s) continue;
    s.old += s.nw; s.nw = 0;
    if (s.old > 0) row(pid, nid).stuck[res] += s.old;
  }
  const list = Object.values(rows);
  list.forEach(r => { stat.stuck[r.nid] += sum(Object.values(r.stuck)); stat.discarded[r.nid] += sum(Object.values(r.lost)); });
  S.nations.forEach(n => {
    const sh = sum(list.filter(r => r.nid === n.id).map(r => sum(Object.values(r.shipped))));
    const sk = stat.stuck[n.id], ls = stat.discarded[n.id];
    log(`  ${n.name}: 운송 ${sh} · 산지 잔류 ${sk}${ls ? ` · 폐기 ${ls}` : ''}`, (sk || ls) ? 'bad' : '');
  });
  return list;
}
async function showTransport(rep, id) {
  rep.sort((a, b) => a.nid.localeCompare(b.nid));
  const cell = o => resChips(o) || '<span class="muted">-</span>';
  await waitAction(`<h2>의무 운송 결과</h2>
    <div class="scroll"><table><thead><tr><th>소유자</th><th>산지</th><th>창고로</th><th>잔류</th><th>폐기</th></tr></thead><tbody>
    ${rep.map(r => `<tr><td>${N(r.nid).name}</td><td>${esc(P[r.pid].name)}</td><td>${cell(r.shipped)}</td><td>${cell(r.stuck)}</td><td>${cell(r.lost)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">운송할 자원이 없습니다</td></tr>'}
    </tbody></table></div>
    <div class="btnrow"><button type="button" class="primary" id="tgo">판매 단계로</button></div>`, res => { $('#tgo').onclick = res; });
  alive(id);
}

/* ---------- 판매 ---------- */
async function salePhase(stat, id) {
  watch('AI 국가들이 판매하고 있습니다.', '판매');
  for (const n of S.nations) if (!n.human) {
    let g = 0;
    for (const r of RES) { g += n.wh[r] * price(n, r); n.wh[r] = 0; }
    if (g) log(`  ${n.name} 판매 ${g}골드`);
    n.gold += g; stat.sold[n.id] = g;
  }
  render();
  const me = human();
  await waitAction(`<h2>판매</h2>
    <p>창고 자원 중 팔 만큼 정하세요. 남긴 자원은 이월되고, 실제로 파는 회담의 단가가 적용됩니다.</p>
    <div class="scroll"><table><thead><tr><th>자원</th><th class="n">창고</th><th class="n">단가</th><th>판매량</th></tr></thead><tbody>
    ${RES.map(r => `<tr><td class="r-${r}">${RK[r]}</td><td class="n">${me.wh[r]}</td><td class="n">${price(me, r)}</td><td><input type="number" id="sell-${r}" min="0" max="${me.wh[r]}" value="${me.wh[r]}" aria-label="${RK[r]} 판매량"></td></tr>`).join('')}
    </tbody></table></div>
    <p id="sellsum" class="num"></p>
    <div class="btnrow"><button type="button" class="primary" id="sgo">판매하고 기본 수입 받기</button></div>`,
    res => {
      const calc = () => sum(RES.map(r => Math.max(0, Math.min(me.wh[r], Math.floor(+$('#sell-' + r).value || 0))) * price(me, r)));
      const upd = () => { $('#sellsum').textContent = `판매 수입 ${calc()}골드 + 기본 수입 ${S.cfg.income}골드`; };
      RES.forEach(r => $('#sell-' + r).oninput = upd); upd();
      $('#sgo').onclick = () => {
        let g = 0;
        RES.forEach(r => { const q = Math.max(0, Math.min(me.wh[r], Math.floor(+$('#sell-' + r).value || 0))); g += q * price(me, r); me.wh[r] -= q; });
        me.gold += g; stat.sold[me.id] = g; if (g) log(`  ${me.name} 판매 ${g}골드`);
        res();
      };
    });
  alive(id);
  S.nations.forEach(n => { n.gold += S.cfg.income; });
  log(`기본 수입 ${S.cfg.income}골드 지급`);
}

/* ---------- 종료 ---------- */
function endGame() {
  const rank = S.nations.slice().sort((a, b) => b.gold - a.gold);
  const top = rank[0].gold, winners = rank.filter(n => n.gold === top);
  log(`게임 종료 — ${winners.map(n => n.name).join(', ')} ${winners.length > 1 ? '공동 ' : ''}승리 (${top}골드)`, 'h');
  setAction(`<h2>게임 종료</h2>
    <ol>${rank.map(n => `<li><b>${n.name}</b>${n.human ? ' (나)' : ''} — ${n.gold}골드 <span class="muted">(창고 미판매 ${resChips(n.wh) || '없음'})</span></li>`).join('')}</ol>
    <p>${winners.length > 1 ? '동점입니다. 기획서상 동점 처리는 미정입니다.' : `${winners[0].name} 승리`}</p>
    <div class="btnrow"><button type="button" id="estats">기록 보기</button><button type="button" class="primary" id="enew">새 게임</button></div>`);
  $('#estats').onclick = showStats; $('#enew').onclick = showSetup;
}

/* ================= 회담 이벤트 ================= */
const COMMON_EVENTS = ['landing', 'bankrupt', 'resistance', 'machine', 'boom', 'malaria', 'debt', 'suez', 'desert', 'cession'];
const SPECIAL_EVENTS = { N: 'agadir', L: 'fashoda', S: 'diamond' };
const EVENT_INFO = {
  landing: ['임시 선착장', '이번 회담 동안 현재 구획의 모든 해안 프로빈스가 항구로 기능한다. 다른 나라가 이용할 때는 일반 항구와 같은 통행권 규칙을 적용한다.'],
  bankrupt: ['식민회사 부도', '골드가 가장 많은 나라가 자원이 산출되는 자기 프로빈스 하나를 골라 나머지 나라에게 경매한다. 낙찰대금은 매도자가 받는다.'],
  resistance: ['원주민 저항', '현재 구획의 철도 한 구간을 이번 회담 동안 쓸 수 없다. 다른 경로가 있으면 우회할 수 있다.'],
  machine: ['새로운 추출기계', '모든 나라의 고무 채취 기술이 영구히 1단계 오른다. 이미 최대 단계였던 나라는 대신 10골드를 받는다.'],
  boom: ['건설 붐', '이번 회담 동안 목재 판매가격이 개당 2골드 오른다. 창고에 비축한 목재도 이번 회담에 팔면 인상된 단가를 받는다.'],
  malaria: ['극심한 말라리아', '지정된 프로빈스는 이번 회담에 자원을 생산하지 않는다. 산지의 기존 재고는 경로가 있으면 평소처럼 반출한다.'],
  debt: ['외교부채', '골드가 가장 적은 나라는 이번 회담 동안 골드가 가장 많은 나라의 철도와 항구를 무료로 이용한다. 제3국 시설은 따로 확보해야 한다.'],
  suez: ['수에즈 운하 개통', '알렉산드리아 소유자는 이번 회담 동안 모든 나라의 철도와 항구를 이용한다. 다른 나라도 소유자에게 5골드를 한 번 내면 같은 권리를 얻고, 소유자는 거절할 수 없다. 시작 시 알렉산드리아가 미소유면 이번 회담 동안 모두 무료로 이용한다.'],
  desert: ['사막의 전설', '회담 종료 시 보유한 사막 프로빈스 1개당 1골드를 받는다. 이번 회담에 낙찰받은 사막도 포함한다.'],
  cession: ['식민지 양도', '프로빈스가 가장 적은 나라는 가장 많은 나라의 프로빈스 하나를 지목해 양도받을 수 있다. 산출량의 3배(항구는 6배) 골드를 기존 소유자에게 지급한다.'],
  agadir: ['아가디르 위기', '회담 종료 시 북아프리카 프로빈스 수를 비교해 단독 1위는 10골드, 공동 1위는 각자 5골드를 받는다.'],
  fashoda: ['파쇼다 대치', '이번 회담의 경매가 끝난 직후 수드 소유자는 남은 회담 동안 나일 분지의 모든 철도와 항구를 자유롭게 이용한다.'],
  diamond: ['다이아몬드 탐사권', '이번 회담의 생산 단계에 남아프리카의 보석 산지마다 보석 산출량이 1개씩 늘어난다.'],
};
const uniqueBy = (f, dir) => {
  const vals = S.nations.map(f), best = dir > 0 ? Math.max(...vals) : Math.min(...vals);
  const who = S.nations.filter((n, i) => vals[i] === best);
  return who.length === 1 ? who[0] : null;
};
const provCount = n => S.provs.filter(p => p.owner === n.id).length;
const baseOut = p => sum(Object.values(p.prod));
const cessionCost = p => baseOut(p) * (p.port ? 6 : 3);

// 이벤트 시작 시 대상 결정. 조건이 안 맞으면 null → 카드를 버리고 다시 뽑는다
const EVENT_SETUP = {
  landing: () => ({}),
  bankrupt: () => {
    const r = uniqueBy(n => n.gold, 1);
    if (!r || !S.provs.some(p => p.owner === r.id && baseOut(p) > 0)) return null;
    return { seller: r.id };
  },
  resistance: () => {
    const reg = curRegion();
    const list = S.railEdges.filter(([a, b]) => P[a].region === reg && P[b].region === reg);
    return list.length ? { blocked: list[rnd(list.length)] } : null;
  },
  machine: () => {
    const maxed = [];
    S.nations.forEach(n => { if (n.ext.rubber >= S.cfg.extCost.length) { n.gold += 10; maxed.push(n.id); } else n.ext.rubber++; });
    return { maxed };
  },
  boom: () => ({}),
  malaria: () => {
    const reg = curRegion();
    const cands = shuffle(S.provs.filter(p => baseOut(p) > 0 && (p.region === reg || p.owner)));
    return cands.length ? { targets: cands.slice(0, 2).map(p => p.id) } : null;
  },
  debt: () => {
    const poor = uniqueBy(n => n.gold, -1), rich = uniqueBy(n => n.gold, 1);
    if (!poor || !rich || poor === rich) return null;
    S.rights.push({ id: S.rightSeq++, grantor: rich.id, grantee: poor.id, scope: 'all', until: S.round, event: true });
    return { poor: poor.id, rich: rich.id };
  },
  suez: () => {
    const ale = provByName('알렉산드리아');
    const owner = ale ? ale.owner : null;
    return { owner, free: !owner, access: owner ? [owner] : [] };
  },
  desert: () => ({}),
  cession: () => {
    const few = uniqueBy(provCount, -1), most = uniqueBy(provCount, 1);
    if (!few || !most || few === most) return null;
    return { few: few.id, most: most.id };
  },
  agadir: () => ({}),
  fashoda: () => (provByName('수드') ? {} : null),
  diamond: () => ({}),
};
function eventTargets() {
  const e = S.event; if (!e) return '';
  switch (e.id) {
    case 'bankrupt': return `매도국: <b>${nm(e.seller)}</b>`;
    case 'resistance': return `막힌 구간: <b>${esc(P[e.blocked[0]].name)} – ${esc(P[e.blocked[1]].name)}</b>`;
    case 'machine': return e.maxed.length ? `10골드 대신 받은 나라: ${e.maxed.map(nm).join(', ')}` : '모든 나라 고무 채취 +1';
    case 'malaria': return `생산 중단: <b>${e.targets.map(t => esc(P[t].name)).join(', ')}</b>`;
    case 'debt': return `<b>${nm(e.poor)}</b>이(가) <b>${nm(e.rich)}</b>의 철도·항구를 무료 이용`;
    case 'suez': return e.free ? '알렉산드리아 미소유 → 이번 회담 모두 무료 이용' : `알렉산드리아 소유: <b>${nm(e.owner)}</b> · 권리 보유: ${e.access.map(nm).join(', ')}`;
    case 'cession': return `양수 후보: <b>${nm(e.few)}</b> ← 보유 최다: <b>${nm(e.most)}</b>`;
    case 'fashoda': return S.fashoda ? `나일 분지 자유 이용: <b>${nm(S.fashoda)}</b>` : '경매 후 수드 소유자 확인';
    default: return '';
  }
}
function renderEventBar() {
  const box = $('#eventbar'); if (!box) return;
  const e = S.event;
  const fash = S.fashoda && !ev('fashoda') ? `<div class="muted" style="font-size:13px">파쇼다 대치: ${nm(S.fashoda)}이(가) 나일 분지 철도·항구 자유 이용 중</div>` : '';
  if (!e) { box.hidden = !fash; box.innerHTML = fash; return; }
  const [name, text] = EVENT_INFO[e.id];
  const me = human();
  const canSuez = e.id === 'suez' && !e.free && e.owner && !e.access.includes(me.id) && phaseBefore('transport');
  box.hidden = false;
  box.innerHTML = `<div class="evhead"><span class="evtag">이번 회담 이벤트</span><b>${name}</b></div><div class="evtext">${text}</div>${eventTargets() ? `<div class="evtarget">${eventTargets()}</div>` : ''}${canSuez ? `<button type="button" class="small" id="suezBuy" ${avail(me) < 5 ? 'disabled' : ''}>5골드 내고 수에즈 권리 얻기</button>` : ''}${fash}`;
  const b = $('#suezBuy'); if (b) b.onclick = () => { buySuez(me); render(); };
}
function buySuez(n) {
  const e = S.event; if (!ev('suez') || e.free || !e.owner || e.access.includes(n.id) || avail(n) < 5) return;
  n.gold -= 5; N(e.owner).gold += 5; e.access.push(n.id);
  log(`  수에즈: ${n.name} → ${nm(e.owner)} 5골드, 이번 회담 모든 철도·항구 이용`);
}
async function eventPhase(stat, id) {
  const reg = curRegion();
  watch(`${REG[reg].name}의 철도·항구·산출량이 공개되었습니다. 이번 회담 이벤트를 뽑습니다.`, '지도·이벤트 공개');
  while (true) {
    const pool = S.deck.slice();
    if (SPECIAL_EVENTS[reg] && !S.specialUsed.includes(reg)) pool.push(SPECIAL_EVENTS[reg]);
    if (!pool.length) { S.event = null; log('이벤트 카드가 남지 않음'); break; }
    // 테스트용: window.__forceEvents 에 카드 id를 넣으면 그 순서대로 우선 뽑는다
    const forced = (window.__forceEvents || []).find(c => pool.includes(c));
    const card = forced || pool[rnd(pool.length)];
    if (forced) window.__forceEvents.splice(window.__forceEvents.indexOf(forced), 1);
    if (Object.values(SPECIAL_EVENTS).includes(card)) S.specialUsed.push(reg); else S.deck.splice(S.deck.indexOf(card), 1);
    const data = EVENT_SETUP[card]();
    if (!data) { log(`  이벤트 '${EVENT_INFO[card][0]}' 대상 조건 불충족 → 버리고 다시 뽑음`); continue; }
    S.event = { id: card, ...data };
    stat.event = EVENT_INFO[card][0];
    log(`이벤트: ${EVENT_INFO[card][0]}`);
    break;
  }
  render();
  if (S.event) {
    const [name, text] = EVENT_INFO[S.event.id];
    await askModal(`<div class="evcard"><span class="evtag">제${S.round}회담 이벤트</span><h2>${name}</h2><p>${text}</p>${eventTargets() ? `<p class="evtarget">${eventTargets()}</p>` : ''}</div>`, [{ label: '확인', value: true, primary: true }]);
    alive(id);
    if (ev('bankrupt')) await bankruptSale(id);
    if (ev('cession')) await cessionPick(id);
    render();
  }
}
async function bankruptSale(id) {
  const seller = N(S.event.seller);
  const cands = S.provs.filter(p => p.owner === seller.id && baseOut(p) > 0);
  let pid;
  if (seller.human) {
    pid = await new Promise(res => {
      const done = v => { S.pickHandler = null; res(v); };
      S.pickHandler = q => { if (cands.some(p => p.id === q)) { done(q); return true; } return false; };
      setAction(`<h2>식민회사 부도</h2><p>골드가 가장 많은 당신이 산출 프로빈스 하나를 팔아야 합니다. 나머지 나라가 경매하고 낙찰대금은 당신이 받습니다.</p>
        <div class="btnrow">${cands.map(p => `<button type="button" data-q="${p.id}">${esc(P[p.id].name)} (${resChips(p.prod)}${p.port ? ', 항구' : ''})</button>`).join('')}</div>`);
      $('#action').querySelectorAll('[data-q]').forEach(b => b.onclick = () => done(b.dataset.q));
    });
  } else pid = cands.sort((a, b) => provValue(seller, [a.id]) - provValue(seller, [b.id]))[0].id;
  alive(id);
  S.auction = { rev: pid, bundle: [pid], high: null, bid: 0, chair: seller.id, cands: [], exclude: [seller.id] };
  S.sel = pid;
  log(`  식민회사 부도: ${seller.name}이(가) ${P[pid].name} 매각`);
  render();
  await bidding(id);
  const A = S.auction;
  if (A.high) { N(A.high).gold -= A.bid; seller.gold += A.bid; P[pid].owner = A.high; log(`  ${nm(A.high)} 낙찰 ${A.bid}골드 → ${seller.name} 수령`); }
  else log(`  입찰 없음 → 매각 무산, ${seller.name}이(가) 계속 보유`);
  S.auction = null; S.sel = null; render();
}
async function cessionPick(id) {
  const few = N(S.event.few), most = N(S.event.most);
  const cands = S.provs.filter(p => p.owner === most.id);
  let pid = null;
  if (few.human) {
    pid = await waitAction(`<h2>식민지 양도</h2><p>프로빈스가 가장 적은 당신은 ${most.name}의 프로빈스 하나를 양도받을 수 있습니다. 산출량×3(항구는 ×6) 골드를 ${most.name}에게 냅니다.</p>
      <div class="btnrow">${cands.map(p => `<button type="button" data-q="${p.id}" ${cessionCost(p) > avail(few) ? 'disabled' : ''}>${esc(p.name)} · ${cessionCost(p)}골드</button>`).join('')}</div>
      <div class="btnrow"><button type="button" id="cskip">양도받지 않음</button><span class="muted">보유 ${few.gold}골드</span></div>`,
      res => { $('#action').querySelectorAll('[data-q]').forEach(b => b.onclick = () => res(b.dataset.q)); $('#cskip').onclick = () => res(null); });
  } else {
    let best = null;
    for (const p of cands) {
      const c = cessionCost(p); if (c > avail(few)) continue;
      const gain = provValue(few, [p.id]) - c;
      if (gain > 0 && (!best || gain > best.gain)) best = { id: p.id, gain };
    }
    pid = best && best.id;
  }
  alive(id);
  if (!pid) { log(`  식민지 양도: ${few.name}이(가) 양도받지 않음`); return; }
  const c = cessionCost(P[pid]);
  few.gold -= c; most.gold += c; P[pid].owner = few.id;
  log(`  식민지 양도: ${P[pid].name} ${most.name} → ${few.name} (${c}골드)`);
}
function afterAuctionEvents() {
  if (ev('fashoda')) {
    const s = provByName('수드');
    S.fashoda = s && s.owner;
    if (S.fashoda) log(`  파쇼다 대치: ${nm(S.fashoda)}이(가) 남은 회담 동안 나일 분지 철도·항구 자유 이용`);
  }
}
function endOfRoundEvents() {
  if (ev('desert')) S.nations.forEach(n => { const k = S.provs.filter(p => p.owner === n.id && p.desert).length; if (k) { n.gold += k; log(`  사막의 전설: ${n.name} 사막 ${k}곳 → ${k}골드`); } });
  if (ev('agadir')) {
    const cnt = S.nations.map(n => S.provs.filter(p => p.owner === n.id && p.region === 'N').length);
    const top = Math.max(...cnt), who = S.nations.filter((n, i) => cnt[i] === top);
    const g = who.length === 1 ? 10 : 5;
    who.forEach(n => n.gold += g);
    log(`  아가디르 위기: ${who.map(n => n.name).join(', ')} ${who.length === 1 ? '단독' : '공동'} 1위(${top}곳) → 각 ${g}골드`);
  }
}

/* ================= AI ================= */
function provValue(n, bundle, forBid) {
  const rem = ROUNDS - S.round + 1;
  const inB = q => bundle.includes(q);
  let v = 0;
  for (const pid of bundle) {
    const p = P[pid];
    const per = sum(RES.map(r => p.prod[r] > 0 ? (p.prod[r] + n.ext[r]) * price(n, r) : 0));
    let ship = exportPath(n.id, pid, null, inB) ? 1 : anyRailToPort(pid) ? 0.5 : 0.15;
    v += per * rem * ship * 0.6;
    if (isPort(pid)) v += 1.3 * rem;
    if (RAIL[pid].length >= 3) v += 0.4 * rem;
  }
  // 기존 영토의 막힌 산지를 뚫어 주는가
  for (const p of S.provs) {
    if (p.owner !== n.id || inB(p.id)) continue;
    const per = sum(RES.map(r => prodAmount(p, r) * price(n, r)));
    if (!per) continue;
    if (!exportPath(n.id, p.id) && exportPath(n.id, p.id, null, inB)) v += per * rem * 0.35;
  }
  return v;
}
function goldLeader() { return S.nations.slice().sort((a, b) => b.gold - a.gold)[0]; }
function aiBundle(chair, rev, cands) {
  // 항구와 이어 주는 칸이면 묶어서 값을 올린다
  const opener = cands.find(c => isPort(c) !== isPort(rev.id) && railNb(rev.id).includes(c));
  let pick = null;
  if (opener && Math.random() < 0.7) pick = opener;
  else if (Math.random() < 0.35) pick = cands.slice().sort((a, b) => provValue(chair, [b]) - provValue(chair, [a]))[0];
  return pick;
}
function aiBid(n) {
  const A = S.auction;
  const reg = S.order[S.round - 1];
  const val = provValue(n, A.bundle) * n.aggr;
  const left = S.provs.filter(p => p.region === reg && !p.owner && !A.bundle.includes(p.id)).length;
  const reserve = Math.min(avail(n) * 0.35, left * 2);
  const cap = Math.min(val, avail(n) - reserve);
  const step = S.cfg.minRaise + (Math.random() < 0.25 ? 1 : 0);
  const next = A.bid + step;
  if (next <= cap) return next;
  if (A.bid + S.cfg.minRaise <= cap) return A.bid + S.cfg.minRaise;
  return null;
}
function aiTech(n) {
  const rem = ROUNDS - S.round + 1;
  for (let guard = 0; guard < 6; guard++) {
    const reserve = S.round < ROUNDS ? 6 : 0;
    let best = null;
    for (const r of RES) {
      const units = sum(S.provs.filter(p => p.owner === n.id).map(p => prodAmount(p, r))) + n.wh[r];
      const cp = techCost(n, 'proc', r);
      if (cp !== null) { const g = units * rem * 0.85; if (g > cp * 1.15 && (!best || g - cp > best.gain)) best = { kind: 'proc', r, gain: g - cp, cost: cp }; }
      const cnt = S.provs.filter(p => p.owner === n.id && p.prod[r] > 0).length;
      const ce = techCost(n, 'ext', r);
      if (ce !== null) { const g = cnt * price(n, r) * rem * 0.7; if (g > ce * 1.15 && (!best || g - ce > best.gain)) best = { kind: 'ext', r, gain: g - ce, cost: ce }; }
    }
    if (!best || avail(n) - best.cost < reserve) break;
    buyTech(n, best.kind, best.r);
  }
}
// 막힌 자원의 가치 (projected 포함)
function blockedEntries(n, extraRights, okExtra) {
  const list = stockList(phaseBefore('produce')).filter(s => s.nid === n.id);
  let blocked = 0, freed = 0;
  const cache = {};
  for (const s of list) {
    const base = cache[s.pid] ??= !!exportPath(n.id, s.pid);
    if (base) continue;
    const v = s.qty * price(n, s.res);
    blocked += v;
    if ((extraRights || okExtra) && exportPath(n.id, s.pid, extraRights, okExtra)) freed += v;
  }
  return { blocked, freed };
}
function aiPassagePlan(o) {
  const { blocked } = blockedEntries(o);
  if (!blocked) return null;
  const others = S.nations.filter(n => n.id !== o.id).map(n => n.id);
  let best = null;
  for (let m = 1; m < (1 << others.length); m++) {
    const subset = others.filter((_, i) => m & (1 << i));
    const { freed } = blockedEntries(o, null, q => P[q].owner && subset.includes(P[q].owner));
    if (freed <= 0) continue;
    const score = freed - subset.length * 2.5;
    if (score > 0 && (!best || score > best.score)) best = { subset, value: freed, score };
  }
  return best;
}
function aiAsk(g, o, share) {
  if (Math.random() < 0.12) return null; // 정치적 거절
  const lead = goldLeader().id === o.id;
  return Math.max(1, Math.ceil(share * 0.22 + (lead ? 2 : 0)));
}

/* ================= 거래 ================= */
const emptySide = () => ({ gold: 0, res: { wood: 0, rubber: 0, gem: 0 }, all: false, provs: [], prod: [] });
let T = null;
function openTrade(prefill) {
  if (!S || S.preview || S.phase === 'end') return;
  const ais = S.nations.filter(n => !n.human);
  T = { partner: (prefill && prefill.partner) || ais[0].id, give: emptySide(), get: emptySide(), dur: 0, result: '' };
  drawTrade();
}
function sideHtml(key, owner) {
  const sd = T[key];
  const provs = S.provs.filter(p => p.owner === owner.id);
  const prodOK = phaseBefore('produce');
  const prodItems = prodOK ? provs.flatMap(p => RES.filter(r => p.prod[r] > 0 && !S.prodRights.some(x => x.prov === p.id && x.res === r && x.round === S.round)).map(r => ({ p, r }))) : [];
  return `<div class="side2"><h3>${key === 'give' ? '내가 주는 것' : `${owner.name}이(가) 주는 것`}</h3>
    <div class="tline">골드 <input type="number" min="0" max="${avail(owner)}" value="${sd.gold}" id="${key}-gold" aria-label="골드"> <span class="muted">/ 가용 ${avail(owner)}</span></div>
    <div class="tline">${RES.map(r => `<label class="r-${r}">${RK[r]} <input type="number" min="0" max="${owner.wh[r]}" value="${sd.res[r]}" id="${key}-${r}" ${owner.wh[r] ? '' : 'disabled'}></label>`).join(' ')}</div>
    <div class="muted" style="font-size:13px">창고 보유 ${resChips(owner.wh, true)}</div>
    <h3>철도·항구 통행권 (${owner.name} 영토)</h3>
    <div class="tline"><button type="button" class="toggle ${sd.all ? 'on' : ''}" data-t="${key}|all">전 영토</button>
    ${provs.map(p => `<button type="button" class="toggle ${sd.provs.includes(p.id) ? 'on' : ''}" data-t="${key}|p|${p.id}" ${sd.all ? 'disabled' : ''}>${esc(p.name)}${p.port ? ' (항구)' : ''}</button>`).join('') || '<span class="muted">영토 없음</span>'}</div>
    <h3>이번 회담 생산권</h3>
    <div class="tline">${prodOK ? (prodItems.map(({ p, r }) => `<button type="button" class="toggle ${sd.prod.some(x => x.prov === p.id && x.res === r) ? 'on' : ''}" data-t="${key}|q|${p.id}|${r}">${esc(p.name)} <span class="r-${r}">${RK[r]} ${prodAmount(p, r)}</span></button>`).join('') || '<span class="muted">팔 수 있는 생산권 없음</span>') : '<span class="muted">이번 회담 생산이 끝나 거래할 수 없음</span>'}</div>
  </div>`;
}
function readTradeInputs() {
  const me = human(), pa = N(T.partner);
  [['give', me], ['get', pa]].forEach(([k, o]) => {
    const g = $('#' + k + '-gold'); if (g) T[k].gold = Math.max(0, Math.min(avail(o), Math.floor(+g.value || 0)));
    RES.forEach(r => { const el = $('#' + k + '-' + r); if (el) T[k].res[r] = Math.max(0, Math.min(o.wh[r], Math.floor(+el.value || 0))); });
  });
  const d = $('#tdur'); if (d) T.dur = +d.value;
}
function drawTrade() {
  const me = human(), pa = N(T.partner);
  const ais = S.nations.filter(n => !n.human);
  openModal(`<h2>거래</h2>
    <div class="tline">상대 ${ais.map(n => `<button type="button" class="toggle ${n.id === T.partner ? 'on' : ''}" data-pa="${n.id}" style="border-left:6px solid ${n.color}">${n.name}</button>`).join('')}</div>
    <div class="trade">${sideHtml('give', me)}${sideHtml('get', pa)}</div>
    <div class="tline" style="margin-top:10px">통행권 유효 기간 <select id="tdur">
      <option value="0" ${T.dur === 0 ? 'selected' : ''}>이번 회담 종료까지</option>
      <option value="1" ${T.dur === 1 ? 'selected' : ''}>다음 회담 종료까지</option>
      <option value="9" ${T.dur === 9 ? 'selected' : ''}>게임 끝까지</option></select>
      ${S.phase === 'sale' || S.phase === 'transport' ? '<span class="muted">이번 회담 운송은 이미 끝났습니다</span>' : ''}</div>
    ${T.result ? `<div class="eval">${T.result}</div>` : ''}
    <div class="btnrow" style="margin-top:12px"><button type="button" class="primary" id="tsend">제안하기</button><button type="button" id="tclose">닫기</button></div>`);
  const body = $('#modalBody');
  body.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => { T.partner = b.dataset.pa; T.give = emptySide(); T.get = emptySide(); T.result = ''; drawTrade(); });
  body.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    readTradeInputs();
    const [k, type, a, r] = b.dataset.t.split('|'); const sd = T[k];
    if (type === 'all') { sd.all = !sd.all; if (sd.all) sd.provs = []; }
    else if (type === 'p') sd.provs = sd.provs.includes(a) ? sd.provs.filter(x => x !== a) : sd.provs.concat(a);
    else if (type === 'q') { const i = sd.prod.findIndex(x => x.prov === a && x.res === r); i >= 0 ? sd.prod.splice(i, 1) : sd.prod.push({ prov: a, res: r }); }
    T.result = ''; drawTrade();
  });
  $('#tclose').onclick = () => { closeModal(); T = null; };
  $('#tsend').onclick = () => { readTradeInputs(); proposeTrade(); };
}
function rightsFrom(sd, grantor, grantee, until) {
  if (sd.all) return [{ grantor, grantee, scope: 'all', until }];
  return sd.provs.map(pid => ({ grantor, grantee, scope: pid, until }));
}
function isEmpty(sd) { return !sd.gold && !sum(Object.values(sd.res)) && !sd.all && !sd.provs.length && !sd.prod.length; }
function rightsValue(n, rights) {
  if (!rights.length) return 0;
  const { freed } = blockedEntries(n, rights);
  const until = rights[0].until;
  const extra = Math.max(0, Math.min(until, ROUNDS) - S.round);
  // 이후 회담 가치는 현재 보유 산지 생산력으로 대략 추정
  let future = 0;
  if (extra) {
    for (const p of S.provs) {
      const holder = p.owner; if (holder !== n.id) continue;
      if (!exportPath(n.id, p.id) && exportPath(n.id, p.id, rights)) future += sum(RES.map(r => prodAmount(p, r) * price(n, r)));
    }
  }
  const nowOk = phaseBefore('transport') ? freed : 0;
  return nowOk + future * extra * 0.6;
}
function prodValue(n, items, extraRights) {
  return sum(items.map(({ prov, res }) => {
    const q = prodAmount(P[prov], res);
    return q * price(n, res) * (exportPath(n.id, prov, extraRights) ? 1 : 0.3);
  }));
}
function evalForAI(ai, me) {
  const until = T.dur === 9 ? ROUNDS : S.round + T.dur;
  const rIn = rightsFrom(T.give, me.id, ai.id, until);  // AI가 받는 권리
  const rOut = rightsFrom(T.get, ai.id, me.id, until);  // AI가 주는 권리
  const recv = T.give.gold + sum(RES.map(r => T.give.res[r] * price(ai, r) * 0.9)) + rightsValue(ai, rIn) + prodValue(ai, T.give.prod, rIn) * 0.9;
  const helpMe = rightsValue(me, rOut);
  const give = T.get.gold + sum(RES.map(r => T.get.res[r] * price(ai, r))) + (rOut.length ? 1 + 0.35 * helpMe : 0) + prodValue(ai, T.get.prod);
  const lead = goldLeader().id === me.id;
  const margin = 0.5 + (lead ? 1.5 : 0) + give * 0.05;
  return { recv, give, margin, ok: recv - give >= margin, rIn, rOut, lead };
}
function proposeTrade() {
  const me = human(), ai = N(T.partner);
  if (isEmpty(T.give) && isEmpty(T.get)) { T.result = '주고받을 것을 고르세요.'; drawTrade(); return; }
  // 잔액·권리 재확인
  if (T.give.gold > avail(me) || T.get.gold > avail(ai)) { T.result = '가용 골드가 부족합니다 (입찰액은 묶여 있습니다).'; drawTrade(); return; }
  if (RES.some(r => T.give.res[r] > me.wh[r] || T.get.res[r] > ai.wh[r])) { T.result = '창고 자원이 부족합니다.'; drawTrade(); return; }
  const dup = T.give.prod.concat(T.get.prod).some(x => S.prodRights.some(y => y.prov === x.prov && y.res === x.res && y.round === S.round));
  if (dup) { T.result = '이미 팔린 생산권이 포함되어 있습니다.'; drawTrade(); return; }
  const e = evalForAI(ai, me);
  const detail = `${ai.name} 평가 — 받는 가치 ${r1(e.recv)} · 주는 가치 ${r1(e.give)} · 요구 이익 ${r1(e.margin)}${e.lead ? ' (선두 견제)' : ''}`;
  if (!e.ok) { T.result = `<b>${ai.name}이(가) 거절했습니다.</b><br><span class="muted">${detail}</span>`; log(`  ${ai.name}이(가) 당신의 거래 제안을 거절`, 'bad'); drawTrade(); return; }
  // 실행
  me.gold -= T.give.gold; ai.gold += T.give.gold; ai.gold -= T.get.gold; me.gold += T.get.gold;
  RES.forEach(r => { me.wh[r] -= T.give.res[r]; ai.wh[r] += T.give.res[r]; ai.wh[r] -= T.get.res[r]; me.wh[r] += T.get.res[r]; });
  e.rIn.concat(e.rOut).forEach(r => S.rights.push({ ...r, id: S.rightSeq++ }));
  T.give.prod.forEach(x => S.prodRights.push({ ...x, round: S.round, seller: me.id, buyer: ai.id }));
  T.get.prod.forEach(x => S.prodRights.push({ ...x, round: S.round, seller: ai.id, buyer: me.id }));
  log(`  거래 성립: 나 ↔ ${ai.name} (${describeTrade()})`);
  T.result = `<b>${ai.name}이(가) 수락했습니다.</b><br><span class="muted">${detail}</span>`;
  T.give = emptySide(); T.get = emptySide();
  render(); drawTrade();
}
function describeTrade() {
  const d = (sd, owner) => {
    const a = [];
    if (sd.gold) a.push(`${sd.gold}골드`);
    RES.forEach(r => sd.res[r] && a.push(`${RK[r]} ${sd.res[r]}`));
    if (sd.all) a.push(`${owner} 전역 통행권`);
    sd.provs.forEach(p => a.push(`${P[p].name} 통행권`));
    sd.prod.forEach(x => a.push(`${P[x.prov].name} ${RK[x.res]} 생산권`));
    return a.join(', ') || '없음';
  };
  return `줌: ${d(T.give, human().name)} / 받음: ${d(T.get, N(T.partner).name)}`;
}

/* ================= 기록·규칙·설정 ================= */
function showStats() {
  if (!S || S.preview) return;
  const ns = S.nations;
  const rows = S.stats.map(s => `<tr><td>${s.round}</td><td>${s.region}</td><td>${s.event || '-'}</td><td class="n">${s.auctions}</td>
    ${ns.map(n => `<td class="n">${s.goldAfter[n.id] ?? '-'}</td>`).join('')}
    ${ns.map(n => `<td class="n">${(s.stuck[n.id] || 0) + (s.discarded[n.id] || 0)}</td>`).join('')}
    <td class="n">${s.ms ? Math.round(s.ms / 1000) + '초' : '진행 중'}</td></tr>`).join('');
  openModal(`<h2>테스트 기록</h2>
    <p class="muted">기획서의 조정 지표: 경매 후 남은 골드, 수출 실패량(산지 잔류+폐기), 구획당 소요 시간.</p>
    <div class="scroll"><table><thead><tr><th>회담</th><th>구획</th><th>이벤트</th><th class="n">경매</th>
    ${ns.map(n => `<th class="n">${n.short} 경매후</th>`).join('')}${ns.map(n => `<th class="n">${n.short} 실패</th>`).join('')}<th class="n">시간</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="9" class="muted">아직 기록이 없습니다</td></tr>'}</tbody></table></div>
    <h3>현재 골드</h3>
    <div>${ns.map(n => `<div style="display:flex;gap:8px;align-items:center;margin:3px 0"><span style="width:5em">${n.name}</span><span style="height:18px;background:${n.color};width:${Math.max(2, n.gold / Math.max(1, ...ns.map(x => x.gold)) * 70)}%;border-radius:4px"></span><b class="num">${n.gold}</b></div>`).join('')}</div>
    <div class="btnrow" style="margin-top:12px"><button type="button" id="scopy">기록 복사 (CSV)</button><button type="button" class="primary" id="sclose">닫기</button></div>`);
  $('#sclose').onclick = closeModal;
  $('#scopy').onclick = async () => {
    const head = ['지도번호', '회담', '구획', '이벤트', '경매수', ...ns.map(n => n.name + '_경매후골드'), ...ns.map(n => n.name + '_수출실패'), '소요초'];
    const csv = [head.join(',')].concat(S.stats.map(s => [S.seed, s.round, s.region, s.event || '', s.auctions, ...ns.map(n => s.goldAfter[n.id] ?? ''), ...ns.map(n => (s.stuck[n.id] || 0) + (s.discarded[n.id] || 0)), s.ms ? Math.round(s.ms / 1000) : ''].join(','))).join('\n');
    try { await navigator.clipboard.writeText(csv); $('#scopy').textContent = '복사됨'; } catch { $('#scopy').textContent = '복사 실패'; }
  };
}
function showRules() {
  openModal(`<div class="rules"><h2>규칙 요약</h2>
    <p>영국·프랑스·독일·포르투갈 중 한 나라를 맡아 여섯 차례 회담 뒤 골드가 가장 많으면 승리합니다. 나머지 나라는 AI가 맡습니다.</p>
    <h3>한 회담의 순서</h3>
    <ol><li><b>프로빈스 경매</b> — 현재 구획의 미소유 프로빈스 하나가 무작위로 공개되고, 의장은 변을 공유하는 미소유 프로빈스 하나를 묶을 수 있습니다. 시작가 0, 의장도 입찰 가능, 최고 입찰자가 묶음 전체를 얻습니다. 아무도 입찰하지 않으면 의장이 무료로 가져갑니다. 의장은 매 경매마다 다음 나라로 넘어갑니다.</li>
    <li><b>기술 업그레이드</b> — 채취(생산 +1), 가공(단가 +1). 이번 회담부터 적용.</li>
    <li><b>협상</b> — 컴퓨터판에서 생산·운송 전에 둔 거래 시간입니다. AI끼리, 또는 AI가 당신에게 통행권을 사려고 제안합니다.</li>
    <li><b>자원 생산</b> — 생산권을 판 물량은 산지에서 구매자 소유가 됩니다.</li>
    <li><b>의무 운송</b> — 철도가 이어지고 소유나 계약으로 경로 전체와 항구를 쓸 수 있으면 기존 재고와 신규 생산분을 모두 창고로 보냅니다. 그 뒤 남은 산지 재고에 자원별 보관 한도를 적용합니다.</li>
    <li><b>판매와 기본 수입</b> — 창고에서 원하는 만큼 팔고 나머지는 이월합니다.</li></ol>
    <h3>거래</h3>
    <p>상단 [거래]로 언제든(입찰 중에도) AI와 골드, 창고 자원, 철도·항구 통행권(전 영토 또는 특정 프로빈스, 기간 지정), 이번 회담 생산권을 주고받을 수 있습니다. AI는 받는 가치와 주는 가치를 계산해 수락 여부를 정하며, 그 계산을 보여 줍니다. 최고 입찰액은 묶여 있어 거래에 쓸 수 없습니다.</p>
    <h3>매판 달라지는 지도</h3>
    <p>칸의 위치·이름·구획과 사막 여부는 고정이고, 철도·항구·산출량은 게임마다 새로 만들어집니다. 완전한 무작위가 아니라 규칙을 지킵니다: 모든 칸이 철도로 항구까지 이어짐(영구 고립 없음), 철도 구간 104~116개·칸당 연결 1~4개, 항구는 해안 칸 중 28~32곳(구획마다 2곳 이상, 사막 항구 2곳 이상), 산출량 총량은 기본 지도의 ±20%. 새 게임 창의 지도 번호가 같으면 같은 지도가 나옵니다.</p>
    <p>다음 회담의 구획명은 한 회담 앞서 공개되고, 철도·항구·산출량은 그 구획의 회담이 시작될 때(첫 경매 전) 공개됩니다. 아직 열리지 않은 구획은 회색으로 가려집니다.</p>
    <h3>회담 이벤트</h3>
    <p>회담마다 공용 카드 10종(임시 선착장, 식민회사 부도, 원주민 저항, 새로운 추출기계, 건설 붐, 극심한 말라리아, 외교부채, 수에즈 운하 개통, 사막의 전설, 식민지 양도)과 현재 구획의 전용 카드(북아프리카 아가디르 위기, 나일 분지 파쇼다 대치, 남아프리카 다이아몬드 탐사권) 가운데 한 장을 공개합니다. 대상은 이벤트 시작 때 정하고, 동률 등으로 대상을 정할 수 없으면 버리고 새로 뽑습니다. 쓴 카드는 다시 나오지 않습니다.</p>
    <h3>이벤트 세칙 (기획서 미정 → 테스트판 임시 결정)</h3>
    <ul><li>식민회사 부도: 매도국에 산출 프로빈스가 없으면 카드 교체, 아무도 입찰하지 않으면 매각 무산(매도국이 계속 보유).</li>
    <li>극심한 말라리아: 현재 구획과 이미 소유된 칸 중 산출이 있는 칸에서 2곳을 무작위로 지정.</li>
    <li>식민지 양도: 양도가는 기술 보너스를 뺀 기본 산출량 기준. 산출량 0인 항구는 기획서 산식대로 0골드.</li></ul>
    <h3>테스트판에서 임시로 정한 세칙</h3>
    <ul><li>입찰은 순서대로 돌며, 포기한 나라는 그 경매에서 빠집니다. 한 나라만 남으면 낙찰. 최소 호가 ${S ? S.cfg.minRaise : 1}골드.</li>
    <li>미소유 프로빈스는 통과할 수 없습니다(설정에서 변경 가능).</li>
    <li>보관 한도를 넘으면 신규 생산분부터, 그중 생산권 구매자 몫부터 폐기합니다.</li>
    <li>통행권은 해당 프로빈스의 철도 통과와 항구 사용을 함께 허락합니다. 출발 산지도 통과 대상입니다.</li>
    <li>동점 처리는 기획서대로 미정이며 공동 승리로 표시합니다.</li></ul>
    <h3>지도 읽기</h3>
    <p>실제 아프리카 해안선 위의 육각형 하나가 프로빈스(110곳)입니다. 굵은 선이 구획 경계, 칸 중심을 잇는 궤도선이 철도입니다. 모든 칸이 철도로 항구까지 이어지지만, 칸마다 철도 연결은 1~2개뿐이라 노선이 길게 한 줄로 이어집니다, 닻 표시가 항구입니다. 칸 안 숫자는 회담당 생산량(목=목재, 고=고무, 보=보석)이고, 소유국은 칸 테두리 색과 위쪽 글자로 표시됩니다. 보관 한도와 철도 연결은 칸을 누르면 아래 정보창에 나옵니다.</p>
    <div class="btnrow"><button type="button" class="primary" id="rclose">닫기</button></div></div>`);
  $('#rclose').onclick = closeModal;
}
function showSetup() {
  let pick = 'UK', count = 4, speed = 250, seed = '';
  const c = JSON.parse(JSON.stringify(DEFAULT_CFG));
  const draw = () => {
    openModal(`<h2>아프리카 회담 · 새 게임</h2>
      <p>맡을 국가를 고르세요. 나머지는 AI가 맡습니다.</p>
      <div class="picker">${NATIONS.map(n => `<button type="button" data-n="${n.id}" class="${n.id === pick ? 'on' : ''}" style="--c:${n.color}">${n.name}</button>`).join('')}</div>
      <div class="tline" style="margin-top:12px">인원 <button type="button" class="toggle ${count === 4 ? 'on' : ''}" data-c="4">4인</button><button type="button" class="toggle ${count === 3 ? 'on' : ''}" data-c="3">3인</button>
      &nbsp; AI 속도 ${[[600, '느리게'], [250, '보통'], [80, '빠르게'], [0, '즉시']].map(([v, l]) => `<button type="button" class="toggle ${speed === v ? 'on' : ''}" data-s="${v}">${l}</button>`).join('')}</div>
      <div class="tline" style="margin-top:10px">지도 번호 <input type="number" id="c-seed" value="${seed}" placeholder="비우면 무작위" style="width:11em;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--panel);font-size:16px"> <span class="muted" style="font-size:13px">같은 번호면 같은 철도·항구·산출량</span></div>
      <details style="margin-top:10px"><summary>경제 수치 조정 (테스트용)</summary>
      <div class="cfg" style="margin-top:8px">
        <label>시작 골드 <input type="number" id="c-start" value="${c.startGold}" min="0"></label>
        <label>기본 수입 <input type="number" id="c-inc" value="${c.income}" min="0"></label>
        ${RES.map(r => `<label>${RK[r]} 단가 <input type="number" id="c-p-${r}" value="${c.price[r]}" min="0"></label>`).join('')}
        <label>최소 호가 <input type="number" id="c-min" value="${c.minRaise}" min="1"></label>
        <label>보관 한도 기본값 <input type="number" id="c-cap" value="${c.capBase}" min="0"></label>
        <label>가공 비용 (쉼표) <input type="text" id="c-proc" value="${c.procCost.join(',')}" style="width:7em;padding:6px;border:1px solid var(--line);border-radius:8px;background:var(--panel);font-size:16px"></label>
        <label>채취 비용 (쉼표) <input type="text" id="c-ext" value="${c.extCost.join(',')}" style="width:7em;padding:6px;border:1px solid var(--line);border-radius:8px;background:var(--panel);font-size:16px"></label>
        <label>미소유 지역 통과 허용 <input type="checkbox" id="c-pass" ${c.unownedPassable ? 'checked' : ''}></label>
      </div><p class="muted" style="font-size:13px">보관 한도 = 기본값 + 그 프로빈스의 총생산량 (최소 3)</p></details>
      <div class="btnrow" style="margin-top:14px"><button type="button" class="primary" id="go">게임 시작</button>${S && !S.preview ? '<button type="button" id="cancel">취소</button>' : ''}</div>`);
    const body = $('#modalBody');
    const read = () => {
      const g = (id, d) => { const v = Math.floor(+$('#' + id).value); return Number.isFinite(v) ? v : d; };
      c.startGold = g('c-start', 30); c.income = g('c-inc', 5); c.minRaise = Math.max(1, g('c-min', 1)); c.capBase = g('c-cap', 2);
      RES.forEach(r => c.price[r] = g('c-p-' + r, c.price[r]));
      const arr = (id, d) => { const a = $('#' + id).value.split(',').map(x => Math.floor(+x)).filter(x => Number.isFinite(x) && x >= 0); return a.length ? a : d; };
      c.procCost = arr('c-proc', c.procCost); c.extCost = arr('c-ext', c.extCost);
      c.unownedPassable = $('#c-pass').checked;
    };
    const keepSeed = () => { seed = $('#c-seed').value; };
    body.querySelectorAll('[data-n],[data-c],[data-s]').forEach(b => b.addEventListener('click', keepSeed, true));
    body.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { read(); pick = b.dataset.n; draw(); });
    body.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { read(); count = +b.dataset.c; draw(); });
    body.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { read(); speed = +b.dataset.s; draw(); });
    $('#go').onclick = () => { read(); const sv = Math.floor(+$('#c-seed').value); closeModal(); newGame(c, pick, count, speed, sv > 0 ? sv : 1 + Math.floor(Math.random() * 999999)); };
    const cc = $('#cancel'); if (cc) cc.onclick = closeModal;
  };
  draw();
}

$('#btnTrade').onclick = () => openTrade();
$('#btnStats').onclick = showStats;
$('#btnRules').onclick = showRules;
$('#btnNew').onclick = showSetup;

// 빈 지도로 먼저 그린 뒤 설정 창을 띄운다
S = { cfg: DEFAULT_CFG, round: 0, phase: 'auction', order: REGIONS.map(r => r.id), nations: NATIONS.map(n => ({ ...n, human: n.id === 'UK', gold: DEFAULT_CFG.startGold, wh: { wood: 0, rubber: 0, gem: 0 }, ext: { wood: 0, rubber: 0, gem: 0 }, proc: { wood: 0, rubber: 0, gem: 0 } })),
  provs: makeProvs(DEFAULT_CFG, MapGen.generate(1)), railEdges: [],
  stocks: {}, rights: [], prodRights: [], chair: null, auction: null, sel: null, viewer: 'UK', highlight: [], log: [], stats: [], preview: true };
P = Object.fromEntries(S.provs.map(p => [p.id, p]));
render();
setAction('<h2>준비</h2><p>새 게임 창에서 국가를 고르세요.</p>');
showSetup();
}
