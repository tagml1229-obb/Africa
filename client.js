// 아프리카 회담 화면: 혼자 하기(브라우저 안에서 엔진 실행)와 멀티(서버의 엔진 상태를 받아 그림)를 같은 화면으로 처리한다.
{
'use strict';
const E = AfricaEngine;
const { RES, RK, NATIONS, REG, ROUNDS, PH_ORDER, EVENT_INFO, ADJ } = E;
const RS = { wood: '목', rubber: '고', gem: '보' };
const RCOL = { wood: '#7a4b1e', rubber: '#2e6b34', gem: '#6b3fa0' };
const NFILL = { UK: '#f2a7ab', FR: '#aebff3', DE: '#bdbab4', PT: '#a3dbb5' };
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sum = a => a.reduce((x, y) => x + y, 0);
const r1 = x => Math.round(x * 10) / 10;
const HR = MAP.R;
const hexPts = (x, y, r) => [0, 1, 2, 3, 4, 5].map(k => { const a = Math.PI / 180 * (60 * k - 90); return `${r1(x + r * Math.cos(a))},${r1(y + r * Math.sin(a))}`; }).join(' ');
const resChips = (o, zero) => RES.filter(r => zero || o[r] > 0).map(r => `<span class="r-${r}">${RS[r]}${o[r] || 0}</span>`).join(' ');
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

/* ================= 연결: 혼자 / 멀티 ================= */
let eng = null;        // 지금 그리는 게임의 엔진 (혼자: 실제 진행, 멀티: 받은 상태를 읽는 도우미)
let mode = null;       // 'solo' | 'multi'
let me = null;         // 내 나라 id
let S = null, P = {};
const ui = { sel: null, viewer: null, highlight: [], hlColor: null, seenEvent: null, actionSig: '', trade: null, tradeMsg: '', room: null, you: null };
let ws = null, wsTag = 0;
const wsWait = {};

function setState(state) {
  S = state; P = eng.P();
  if (!ui.viewer) ui.viewer = me;
  scheduleRender();
}
let rq = 0;
function scheduleRender() { if (!rq) rq = requestAnimationFrame(() => { rq = 0; render(); }); }

// 행동 보내기 → 결과(Promise)
function sendAct(action) {
  if (mode === 'solo') return Promise.resolve(eng.act(me, action));
  return new Promise(res => { const tag = ++wsTag; wsWait[tag] = res; wsSend({ t: 'act', action, tag }); });
}
const answer = value => { const p = S.pending[me]; if (p) sendAct({ type: 'answer', id: p.id, value }); };

/* ---------- 혼자 하기 ---------- */
function startSolo(cfg, nation, count, speed, seed) {
  mode = 'solo'; me = nation; ui.viewer = nation; ui.seenEvent = null; ui.sel = null; ui.actionSig = '';
  const all = NATIONS.map(n => n.id);
  let ids = all;
  if (count === 3) { const drop = nation === 'PT' ? 'DE' : 'PT'; ids = all.filter(x => x !== drop); }
  const thisEng = E.createEngine({ update: () => { if (eng === thisEng) setState(thisEng.state); }, forceEvents: window.__forceEvents });
  eng = thisEng;
  eng.newGame({ cfg, seed, speed, seats: ids.map(id => ({ nation: id, human: id === nation, player: id === nation ? '나' : 'AI' })) });
  setState(eng.state);
  focusRegion(S.order[0]);
  eng.run().catch(e => { console.error(e); setAction(`<h2>오류</h2><p>${esc(e.message)}</p>`); });
}

/* ---------- 멀티 ---------- */
const hasServer = () => location.protocol.startsWith('http');
function wsSend(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
function connect(first) {
  return new Promise((resolve, reject) => {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onopen = () => { $('#conn').textContent = ''; first && wsSend(first); resolve(); };
    ws.onerror = () => reject(new Error('서버에 연결할 수 없습니다'));
    ws.onclose = () => {
      if (mode !== 'multi') return;
      $('#conn').textContent = '연결 끊김 · 다시 연결 중';
      setTimeout(() => { const code = store.get('africa.room'), token = store.get('africa.token'); if (code) connect({ t: 'join', code, token, name: store.get('africa.name') }).catch(() => {}); }, 2000);
    };
    ws.onmessage = e => onMessage(JSON.parse(e.data));
  });
}
function onMessage(m) {
  if (m.t === 'joined') { store.set('africa.room', m.code); store.set('africa.token', m.token); history.replaceState(null, '', '?room=' + m.code); }
  else if (m.t === 'room') {
    ui.room = m.room; ui.you = m.you; me = m.you.nation;
    if (!m.room.started) showLobby(); else if ($('#modal').dataset.kind === 'lobby') closeModal();
    if (S) scheduleRender();
  } else if (m.t === 'state') {
    if (!eng) eng = E.createEngine({});
    eng.load(m.state); setState(eng.state);
    if (ui.room && !ui.room.started) ui.room.started = true;
    if ($('#modal').dataset.kind === 'lobby') closeModal();
    if (!ui.focused) { ui.focused = true; focusRegion(S.order[Math.max(0, S.round - 1)]); }
  } else if (m.t === 'result') { const f = wsWait[m.tag]; delete wsWait[m.tag]; f && f(m.res); }
  else if (m.t === 'error') toast(m.msg);
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 3500);
}

/* ================= 렌더 ================= */
function render() {
  if (!S) return;
  renderStatus(); renderSteps(); renderEventBar(); renderRegionBar(); renderInfo(); renderMap(); renderLedger(); renderAction(); renderOffers(); renderLog();
  maybeShowEvent();
}
function renderStatus() {
  const ph = { event: '지도·이벤트 공개', auction: '프로빈스 경매', tech: '기술 업그레이드', negotiate: '협상', produce: '자원 생산', transport: '의무 운송', sale: '판매와 기본 수입', end: '게임 종료' }[S.phase];
  const cur = S.round ? REG[S.order[S.round - 1]].name : '';
  const nxt = S.order[S.round] ? REG[S.order[S.round]].name : '없음';
  const room = mode === 'multi' && ui.room ? ` · 방 ${ui.room.code}` : '';
  $('#status').textContent = S.phase === 'end' ? `게임 종료 · 지도 #${S.seed}${room}` : `제${S.round}회담 · ${cur} · ${ph} · 다음 예고: ${nxt} · 지도 #${S.seed}${room}`;
}
const STEPS = [['event', '이벤트'], ['auction', '경매'], ['tech', '기술'], ['negotiate', '협상'], ['produce', '생산'], ['transport', '운송'], ['sale', '판매']];
function renderSteps() {
  const i = PH_ORDER.indexOf(S.phase);
  $('#steps').innerHTML = STEPS.map(([k, l], j) => `<span class="${k === S.phase ? 'cur' : j < i ? 'done' : ''}">${l}</span>`).join('');
}
function renderRegionBar() {
  $('#regionbar').innerHTML = S.order.map((id, i) => {
    const cls = i + 1 === S.round ? 'cur' : i === S.round ? 'next' : i + 1 < S.round ? 'done' : '';
    return `<span class="${cls}">${i + 1}. ${REG[id].name}</span>`;
  }).join('');
}
function renderLog() {
  const ol = $('#log');
  const atEnd = ol.scrollHeight - ol.scrollTop - ol.clientHeight < 30;
  ol.innerHTML = S.log.slice(-250).map(l => `<li class="${l.cls || ''}">${esc(l.msg)}</li>`).join('');
  if (atEnd) ol.scrollTop = ol.scrollHeight;
}

/* ---------- 지도 ---------- */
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
function clampView() {
  const [X, Y, W0, H0] = MAP.view;
  view[0] = Math.max(X - view[2] * 0.2, Math.min(X + W0 - view[2] * 0.8, view[0]));
  view[1] = Math.max(Y - view[3] * 0.2, Math.min(Y + H0 - view[3] * 0.8, view[1]));
}
function zoomAt(f, cx, cy) {
  const [, , W0, H0] = MAP.view;
  const w = Math.max(W0 / 5, Math.min(W0, view[2] * f)), h = w * H0 / W0;
  if (cx === undefined) { cx = view[0] + view[2] / 2; cy = view[1] + view[3] / 2; }
  const rx = (cx - view[0]) / view[2], ry = (cy - view[1]) / view[3];
  view = [cx - rx * w, cy - ry * h, w, h]; clampView(); applyView();
}
function focusRegion(reg) {
  const ps = MAP.provs.filter(p => p.region === reg);
  const [, , W0, H0] = MAP.view;
  const x0 = Math.min(...ps.map(p => p.x)) - HR * 2.2, x1 = Math.max(...ps.map(p => p.x)) + HR * 2.2;
  const y0 = Math.min(...ps.map(p => p.y)) - HR * 2.2, y1 = Math.max(...ps.map(p => p.y)) + HR * 2.2;
  let w = Math.max(x1 - x0, (y1 - y0) * W0 / H0, W0 / 2.6); w = Math.min(w, W0);
  const h = w * H0 / W0;
  view = [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h]; clampView(); applyView();
}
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
const anchor = (x, y, fill) => `<g transform="translate(${r1(x)},${r1(y)})" pointer-events="none"><circle r="6.2" fill="${fill}" stroke="#fff" stroke-width="1"/><path d="M0 -3.6v7M-2.4 -1.4h4.8M-3.2 1.3q3.2 3.8 6.4 0" stroke="#fff" stroke-width="1.15" fill="none" stroke-linecap="round"/></g>`;
function renderMap() {
  const svg = $('#map');
  applyView();
  const [vx, vy, vw, vh] = MAP.view;
  const rev = r => eng.revealed(r);
  const curReg = S.phase !== 'end' ? eng.curRegion() : null;
  const A = S.auction;
  const myPend = S.pending[me];
  let cells = '', grid = '', regionL = '', terr = '', focus = '', labels = '', names = '';
  for (const p of S.provs) {
    const dim = curReg && p.region !== curReg && !p.owner;
    const fill = p.owner ? NFILL[p.owner] : !rev(p.region) ? '#b9b1a1' : REG[p.region].tint;
    cells += `<polygon class="cell" data-id="${p.id}" points="${hexPts(p.x, p.y, HR + 0.7)}" fill="${fill}" fill-opacity="${dim ? 0.45 : 1}"/>`;
    SIDES[p.id].forEach((sd, k) => {
      const q = sd.nb ? P[sd.nb] : null;
      if (q && k < 3) {
        if (p.owner && p.owner === q.owner) { if (p.region !== q.region) regionL += seg(p, sd, 0, 'stroke="#3d2f20" stroke-opacity=".35" stroke-width="1" stroke-dasharray="3 3"'); }
        else if (p.owner && q.owner) grid += seg(p, sd, 0, 'stroke="#2b2118" stroke-width="1.6"');
        else if (p.region !== q.region) regionL += seg(p, sd, 0, 'stroke="#3d2f20" stroke-width="1.8"');
        else if (!p.owner && !q.owner) grid += seg(p, sd, 0, 'stroke="#3d2f20" stroke-opacity=".28" stroke-width=".8"');
        else grid += seg(p, sd, 0, 'stroke="#3d2f20" stroke-opacity=".5" stroke-width="1"');
      }
      if (p.owner && (!q || q.owner !== p.owner)) terr += seg(p, sd, 2.2, `stroke="${eng.N(p.owner).color}" stroke-width="4" stroke-linecap="round"`);
      if (curReg && p.region === curReg && (!q || q.region !== curReg)) focus += seg(p, sd, 0, 'stroke="#ffd23f" stroke-width="3.2" stroke-linecap="round"');
    });
  }
  let ties = '', dots = '', blocked = '';
  for (const [a, b] of S.railEdges) {
    const pa = P[a], pb = P[b];
    if (!rev(pa.region) && !rev(pb.region)) continue;
    if (eng.railBlocked(a, b)) {
      const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2, x = `M${mx - 6},${my - 6}L${mx + 6},${my + 6}M${mx + 6},${my - 6}L${mx - 6},${my + 6}`;
      blocked += `<line x1="${pa.x}" y1="${pa.y}" x2="${pb.x}" y2="${pb.y}" stroke="#c62828" stroke-width="3" stroke-dasharray="4 3"/><path d="${x}" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="${x}" stroke="#c62828" stroke-width="3.2" stroke-linecap="round"/>`;
      continue;
    }
    ties += `M${pa.x},${pa.y}L${pb.x},${pb.y}`;
  }
  for (const p of S.provs) if (eng.rail(p.id).length && rev(p.region)) dots += `<circle cx="${p.x}" cy="${p.y}" r="2.6" fill="#3b2a19"/>`;
  const rails = `<g pointer-events="none"><path d="${ties}" stroke="#fffaf0" stroke-opacity=".75" stroke-width="7" stroke-linecap="round" fill="none"/><path d="${ties}" stroke="#3b2a19" stroke-width="5" stroke-dasharray="1.2 3.2" fill="none"/><path d="${ties}" stroke="#3b2a19" stroke-width="1.6" stroke-linecap="round" fill="none"/>${dots}${blocked}</g>`;
  for (const t of territories()) {
    if (t.ids.length < 3) continue;
    const cx = sum(t.ids.map(i => P[i].x)) / t.ids.length, cy = sum(t.ids.map(i => P[i].y)) / t.ids.length;
    const fs = Math.min(34, 9 + Math.sqrt(t.ids.length) * 5);
    names += `<text x="${r1(cx)}" y="${r1(cy + fs * 0.35)}" text-anchor="middle" font-size="${r1(fs)}" font-weight="700" fill="${eng.N(t.owner).color}" fill-opacity=".28" letter-spacing="2" pointer-events="none">${eng.N(t.owner).name}</text>`;
  }
  let hl = '';
  if (ui.highlight.length > 1) {
    const pts = ui.highlight.map(id => `${P[id].x},${P[id].y}`).join(' ');
    hl = `<polyline points="${pts}" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".9" pointer-events="none"/><polyline points="${pts}" fill="none" stroke="${ui.hlColor || '#f0b400'}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
  }
  for (const p of S.provs) {
    const t = (y, size, fill, body, w = 700) => `<text x="${p.x}" y="${r1(y)}" text-anchor="middle" font-size="${size}" font-weight="${w}" fill="${fill}" stroke="#fffaf3" stroke-width="2.6" paint-order="stroke" pointer-events="none">${body}</text>`;
    const nmz = esc(p.name.length > 6 ? p.name.slice(0, 6) + '…' : p.name);
    if (!rev(p.region)) { labels += t(p.y + 3, 9, '#5f584c', nmz, 500); continue; }
    labels += t(p.y - 2, 9.5, '#1d1a16', nmz);
    if (eng.ev('malaria') && S.event.targets.includes(p.id)) labels += `<g transform="translate(${r1(p.x - 15)},${r1(p.y - 17)})" pointer-events="none"><circle r="6.5" fill="#c62828" stroke="#fff" stroke-width="1"/><path d="M0 -3.5v7M-3.5 0h7" stroke="#fff" stroke-width="2"/></g>`;
    if (p.port) labels += anchor(p.x, p.y - 17, '#123a52');
    else if (eng.isPort(p.id)) labels += anchor(p.x, p.y - 17, '#e07b00');
    const pr = RES.filter(r => p.prod[r] > 0);
    labels += pr.length ? t(p.y + 10.5, 10.5, '#1d1a16', pr.map(r => `<tspan fill="${RCOL[r]}">${RS[r]}${p.prod[r]}${r === 'gem' && eng.ev('diamond') && p.region === 'S' ? '+1' : ''}</tspan>`).join(' ')) : (p.desert ? t(p.y + 10, 8, '#7a6c57', '사막', 500) : '');
    const sp = S.stocks[p.id];
    if (sp) {
      const parts = [];
      for (const nid in sp) { const tt = sum(RES.map(r => sp[nid][r] ? sp[nid][r].old + sp[nid][r].nw : 0)); if (tt) parts.push(`${eng.N(nid).short}${tt}`); }
      if (parts.length) labels += `<g pointer-events="none"><rect x="${r1(p.x - 16)}" y="${r1(p.y + 15)}" width="32" height="10" rx="5" fill="#8a1f10"/><text x="${p.x}" y="${r1(p.y + 22.5)}" text-anchor="middle" font-size="7.5" font-weight="700" fill="#fff">${parts.join('·')}</text></g>`;
    }
  }
  let auc = '';
  if (A) for (const id of A.bundle) { const p = P[id]; auc += `<polygon class="pulse" points="${hexPts(p.x, p.y, HR - 1.8)}" fill="#e2462f" fill-opacity=".14" stroke="#e2462f" stroke-width="4" pointer-events="none"/>`; }
  const pickable = myPend && (myPend.type === 'bundle' || myPend.type === 'bankrupt' || myPend.type === 'cession') ? myPend.cands : (A && A.cands) || [];
  for (const id of pickable) { const p = P[id]; auc += `<polygon points="${hexPts(p.x, p.y, HR - 5)}" fill="none" stroke="#e2462f" stroke-width="2.4" stroke-dasharray="5 4" pointer-events="none"/>`; }
  let sel = '';
  if (ui.sel) { const p = P[ui.sel]; sel = `<polygon points="${hexPts(p.x, p.y, HR - 1)}" fill="none" stroke="#111" stroke-width="5" pointer-events="none"/><polygon points="${hexPts(p.x, p.y, HR - 1)}" fill="none" stroke="#ffd23f" stroke-width="2.6" pointer-events="none"/>`; }
  svg.innerHTML = `<defs><clipPath id="land"><path d="${MAP.outline}"/></clipPath></defs>
    <rect x="${vx - vw}" y="${vy - vh}" width="${vw * 3}" height="${vh * 3}" fill="#123a52"/>
    <path d="${MAP.outline}" fill="#d9ccb0" stroke="#2a5a75" stroke-width="10" stroke-linejoin="round"/>
    <g clip-path="url(#land)">${cells}${grid}${regionL}${terr}${focus}</g>
    <path d="${MAP.outline}" fill="none" stroke="#f1ead9" stroke-width="1.6" stroke-linejoin="round" pointer-events="none"/>
    ${names}${rails}${hl}${labels}${auc}${sel}`;
}

/* ---------- 장부 ---------- */
function seatInfo(nid) { return mode === 'multi' && ui.room ? ui.room.seats.find(s => s.nation === nid) : null; }
function renderLedger() {
  const host = mode === 'multi' && ui.you && ui.you.host;
  $('#ledger').innerHTML = S.nations.map(n => {
    const provs = S.provs.filter(p => p.owner === n.id);
    const lock = S.auction && S.auction.high === n.id ? ` <span class="muted" style="font-size:13px">(입찰 묶임 ${S.auction.bid})</span>` : '';
    const rights = S.rights.filter(r => r.grantee === n.id && r.until >= S.round).map(r => `<span class="chip">${eng.N(r.grantor).short}→${n.short} 이용권 ~${r.until}회담</span>`).join('');
    const tech = RES.filter(r => n.ext[r] || n.proc[r]).map(r => `<span class="chip">${RK[r]} 채취${n.ext[r]}·가공${n.proc[r]}</span>`).join('');
    const out = { wood: 0, rubber: 0, gem: 0 }; provs.forEach(p => RES.forEach(r => out[r] += eng.prodAmount(p, r)));
    const seat = seatInfo(n.id);
    let who = n.id === me ? '나' : n.human ? (n.player || '플레이어') : 'AI';
    if (seat && !seat.ai) who = esc(seat.name) + (n.id === me ? ' (나)' : '') + (!seat.connected ? ' · 연결 끊김' : '') + (!n.human ? ' · AI 대행' : '');
    const waiting = S.pending[n.id] ? '<span class="chip" style="background:#e0a100;color:#1d1a16">결정 중</span>' : '';
    const toAI = host && seat && !seat.ai && n.id !== me ? `<button type="button" class="small" data-toai="${n.id}" data-on="${n.human ? 1 : 0}">${n.human ? 'AI에게 맡기기' : '플레이어에게 돌려주기'}</button>` : '';
    return `<div class="nation ${n.id === me ? 'me' : ''}" style="--c:${n.color};--f:${NFILL[n.id]}">
      <div class="nm"><span>${n.name}</span>${S.phase === 'auction' && S.nations[S.chair] === n ? '<span class="chip">의장</span>' : ''}</div>
      <div class="muted" style="font-size:13px">${who} ${waiting}</div>
      <div class="gold num">${n.gold}<span style="font-size:14px"> 골드</span>${lock}</div>
      <div>창고 ${resChips(n.wh, true)}</div>
      <div class="muted">프로빈스 ${provs.length} · 항구 ${provs.filter(p => p.port).length}</div>
      <div>회담당 생산 ${resChips(out, true)}</div>
      <div class="chips">${tech}${rights}</div>${toAI}
    </div>`;
  }).join('');
  $('#ledger').querySelectorAll('[data-toai]').forEach(b => b.onclick = () => wsSend({ t: 'toAI', nation: b.dataset.toai, on: b.dataset.on === '1' }));
}

/* ---------- 칸 정보 ---------- */
function renderInfo() {
  const box = $('#info');
  if (!ui.sel) { box.hidden = true; box.innerHTML = ''; ui.highlight = []; return; }
  box.hidden = false;
  const p = P[ui.sel];
  const close = `<button type="button" class="small close" id="infoX">닫기</button><h3>${esc(p.name)} <span class="muted" style="font-size:14px;font-weight:400">${REG[p.region].name}</span></h3>`;
  if (!eng.revealed(p.region)) {
    ui.highlight = [];
    box.innerHTML = close + '<p class="muted">아직 공개되지 않은 구획입니다. 이 구획의 회담이 시작될 때 철도·항구·산출량이 공개됩니다.</p>';
  } else {
    const sp = S.stocks[p.id] || {};
    const stocks = Object.keys(sp).map(nid => {
      const t = RES.filter(r => sp[nid][r] && sp[nid][r].old + sp[nid][r].nw > 0).map(r => `<span class="r-${r}">${RK[r]} ${sp[nid][r].old + sp[nid][r].nw}</span>`).join(' ');
      return t ? `${eng.N(nid).name}: ${t}` : '';
    }).filter(Boolean).join(' / ') || '없음';
    const v = eng.N(ui.viewer) || S.nations[0];
    let route;
    const path = eng.exportPath(v.id, p.id);
    if (path) { route = `<b style="color:#2e7d32">수출 가능</b> — ${path.map(id => esc(P[id].name)).join(' → ')}`; ui.highlight = path; ui.hlColor = '#ffd23f'; }
    else {
      const b = eng.blockedRoute(v.id, p.id);
      if (!b) { route = '<b style="color:#c62828">철도로 닿는 항구가 없음</b>'; ui.highlight = []; }
      else {
        const need = [...new Set(b.blockers.map(q => P[q].owner ? `${eng.nm(P[q].owner)} 이용권` : `미소유 ${P[q].name}`))];
        route = `<b style="color:#c62828">막힘</b> — 최단 경로 ${b.path.map(id => esc(P[id].name)).join(' → ')}<br>필요: ${esc(need.join(', '))}`;
        ui.highlight = b.path; ui.hlColor = '#ff7a59';
      }
    }
    const opts = S.nations.map(n => `<option value="${n.id}" ${n.id === v.id ? 'selected' : ''}>${n.name}</option>`).join('');
    box.innerHTML = close + `<div class="row"><span>소유: <b>${eng.nm(p.owner)}</b></span><span>생산: ${RES.filter(r => p.prod[r]).map(r => `<span class="r-${r}">${RK[r]} ${p.prod[r]}</span>`).join(' ') || '없음'}</span><span>자원별 보관 한도 ${p.cap}</span>${eng.isPort(p.id) ? '<span>항구 있음</span>' : ''}</div>
      <div>철도: ${eng.rail(p.id).map(id => esc(P[id].name)).join(', ') || '없음'}</div>
      <div>산지 재고: ${stocks}</div>
      <div style="margin-top:6px">수출 경로 보기 국가 <select id="viewer">${opts}</select></div>
      <div>${route}</div>`;
    $('#viewer').onchange = e => { ui.viewer = e.target.value; render(); };
  }
  $('#infoX').onclick = () => { ui.sel = null; render(); };
}

/* ---------- 이벤트 ---------- */
function eventTargets() {
  const e = S.event; if (!e) return '';
  const nm = eng.nm;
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
  const box = $('#eventbar');
  const e = S.event;
  const fash = S.fashoda && !eng.ev('fashoda') ? `<div class="muted" style="font-size:13px">파쇼다 대치: ${eng.nm(S.fashoda)}이(가) 나일 분지 철도·항구 자유 이용 중</div>` : '';
  if (!e) { box.hidden = !fash; box.innerHTML = fash; return; }
  const [name, text] = EVENT_INFO[e.id];
  const mine = eng.N(me);
  const canSuez = mine && e.id === 'suez' && !e.free && e.owner && !e.access.includes(me) && eng.phaseBefore('transport');
  box.hidden = false;
  box.innerHTML = `<div class="evhead"><span class="evtag">이번 회담 이벤트</span><b>${name}</b></div><div class="evtext">${text}</div>${eventTargets() ? `<div class="evtarget">${eventTargets()}</div>` : ''}${canSuez ? `<button type="button" class="small" id="suezBuy" ${eng.avail(mine) < 5 ? 'disabled' : ''}>5골드 내고 수에즈 권리 얻기</button>` : ''}${fash}`;
  const b = $('#suezBuy'); if (b) b.onclick = () => sendAct({ type: 'suez' }).then(r => r.ok || toast(r.msg));
}
function maybeShowEvent() {
  const e = S.event; if (!e) return;
  const key = S.seed + ':' + e.round + ':' + e.id;
  if (ui.seenEvent === key || !$('#modal').hidden) return;
  ui.seenEvent = key;
  const [name, text] = EVENT_INFO[e.id];
  openModal(`<div class="evcard"><span class="evtag">제${e.round}회담 이벤트</span><h2>${name}</h2><p>${text}</p>${eventTargets() ? `<p class="evtarget">${eventTargets()}</p>` : ''}</div><div class="btnrow" style="margin-top:14px"><button type="button" class="primary" id="evok">확인</button></div>`, 'event');
  $('#evok').onclick = closeModal;
}

/* ---------- 행동 패널 ---------- */
function setAction(html) { $('#action').innerHTML = html; }
const bundleSummary = bundle => {
  const prod = { wood: 0, rubber: 0, gem: 0 };
  bundle.forEach(q => RES.forEach(r => prod[r] += P[q].prod[r] || 0));
  const ports = bundle.filter(q => P[q].port).length;
  return `${bundle.map(q => esc(P[q].name)).join(' + ')} — 생산 ${resChips(prod) || '없음'}${ports ? ` · 항구 ${ports}` : ''}`;
};
function transportTable() {
  const rep = S.lastTransport || [];
  if (!rep.length) return '';
  const cell = o => resChips(o) || '<span class="muted">-</span>';
  return `<details ${S.phase === 'sale' ? 'open' : ''}><summary>이번 회담 운송 결과</summary><div class="scroll"><table><thead><tr><th>소유자</th><th>산지</th><th>창고로</th><th>잔류</th><th>폐기</th></tr></thead><tbody>
    ${rep.map(r => `<tr><td>${eng.N(r.nid).name}</td><td>${esc(P[r.pid].name)}</td><td>${cell(r.shipped)}</td><td>${cell(r.stuck)}</td><td>${cell(r.lost)}</td></tr>`).join('')}</tbody></table></div></details>`;
}
function blockedSummary() {
  const list = eng.stockList(eng.phaseBefore('produce')).filter(s => s.nid === me);
  const by = {};
  list.forEach(s => { if (!eng.exportPath(me, s.pid)) { by[s.pid] = by[s.pid] || { wood: 0, rubber: 0, gem: 0 }; by[s.pid][s.res] += s.qty; } });
  return Object.keys(by).map(pid => `${esc(P[pid].name)}(${resChips(by[pid])})`).join(', ');
}
function renderAction() {
  if (S.preview) return;
  const p = S.pending[me];
  const mine = eng.N(me);
  // 입력 중인 값이 지워지지 않도록, 내용이 바뀔 때만 다시 그린다
  const waitingFor = Object.keys(S.pending).filter(k => k !== me).map(eng.nm);
  const sig = JSON.stringify([p && p.id, S.phase, S.status, waitingFor, p && p.type === 'tech' && mine.gold, S.auction && [S.auction.bid, S.auction.high, S.auction.turn], S.phase === 'end' && S.result]);
  if (sig === ui.actionSig) return;
  ui.actionSig = sig;
  if (S.phase === 'end' && S.result) {
    const rank = S.result.rank.map(r => eng.N(r.id));
    setAction(`<h2>게임 종료</h2><ol>${rank.map(n => `<li><b>${n.name}</b>${n.id === me ? ' (나)' : ''} — ${n.gold}골드 <span class="muted">(창고 미판매 ${resChips(n.wh) || '없음'})</span></li>`).join('')}</ol>
      <p>${S.result.winners.length > 1 ? '동점입니다. 기획서상 동점 처리는 미정입니다.' : `${eng.nm(S.result.winners[0])} 승리`}</p>
      <div class="btnrow"><button type="button" id="estats">기록 보기</button><button type="button" class="primary" id="enew">처음 화면</button></div>`);
    $('#estats').onclick = showStats; $('#enew').onclick = showHome;
    return;
  }
  if (!p || !mine) {
    const w = waitingFor.length ? `<p class="muted">결정을 기다리는 중: ${waitingFor.join(', ')}</p>` : '';
    const A = S.auction;
    const auc = A ? `<p>${bundleSummary(A.bundle)}<br>현재 최고 <b>${A.bid}골드</b> (${A.high ? eng.nm(A.high) : '입찰 없음'})</p>` : '';
    setAction(`<h2>${esc(S.status || '진행 중')}</h2>${auc}${w}${S.phase === 'sale' || S.phase === 'transport' ? transportTable() : ''}<p class="muted">거래는 상단 [거래]에서 언제든 열 수 있습니다.</p>`);
    return;
  }
  const done = v => answer(v);
  switch (p.type) {
    case 'bundle': {
      const rev = P[p.rev];
      setAction(`<h2>당신이 의장입니다</h2><p><b>${esc(rev.name)}</b>이(가) 공개되었습니다. 단독으로 내놓거나, 변을 공유하는 미소유 프로빈스 하나를 붙일 수 있습니다. 지도의 점선 칸을 눌러도 됩니다.</p>
        <div class="btnrow"><button type="button" class="primary" id="solo">단독 경매</button>
        ${p.cands.map(c => `<button type="button" data-c="${c}">+ ${esc(P[c].name)} (${RES.filter(r => P[c].prod[r]).map(r => RS[r] + P[c].prod[r]).join(' ') || '생산 없음'}${P[c].port ? ', 항구' : ''})</button>`).join('')}</div>`);
      $('#solo').onclick = () => done(null);
      $('#action').querySelectorAll('[data-c]').forEach(b => b.onclick = () => done(b.dataset.c));
      break;
    }
    case 'bid': {
      const A = S.auction, min = p.min, max = eng.avail(mine);
      const myVal = r1(eng.provValue(mine, A.bundle));
      setAction(`<h2>입찰 차례${A.special === 'bankrupt' ? ' · 식민회사 부도 매각' : ''}</h2><p>${bundleSummary(A.bundle)}</p>
        <div class="bidbox"><div><div class="muted">현재 최고</div><div class="bigbid num">${A.bid}<span style="font-size:16px"> 골드</span></div><div class="muted">${A.high ? eng.nm(A.high) : '입찰 없음'}</div></div>
        <div class="muted" style="font-size:13.5px">남은 회담 ${ROUNDS - S.round + 1}회 · 내 기준 예상 가치 약 ${myVal}골드<br>남은 참가: ${(A.active || []).map(eng.nm).join(', ')}</div></div>
        ${max >= min ? `<div class="btnrow"><button type="button" class="primary" data-b="${min}">${min} 입찰</button>
          ${[2, 5].map(k => min + k - 1 <= max ? `<button type="button" data-b="${min + k - 1}">${min + k - 1}</button>` : '').join('')}
          <input type="number" id="bidv" min="${min}" max="${max}" value="${min}" aria-label="입찰액"><button type="button" id="bidgo">직접 입찰</button></div>`
          : `<p class="muted">가용 골드(${max})가 최소 호가(${min})보다 적습니다.</p>`}
        <div class="btnrow"><button type="button" id="pass">포기</button><span class="muted">가용 ${max}골드</span></div>`);
      $('#action').querySelectorAll('[data-b]').forEach(b => b.onclick = () => done(+b.dataset.b));
      const go = $('#bidgo'); if (go) go.onclick = () => { const v = Math.floor(+$('#bidv').value); if (v >= min && v <= max) done(v); else $('#bidv').focus(); };
      $('#pass').onclick = () => done(null);
      break;
    }
    case 'tech': {
      setAction(`<h2>기술 업그레이드</h2><p>채취: 그 자원을 생산하는 내 프로빈스마다 회담당 +1. 가공: 판매 단가 +1골드. 이번 회담부터 적용됩니다.</p>
        <div class="scroll"><table><thead><tr><th>자원</th><th class="n">단가</th><th>채취</th><th>가공</th></tr></thead><tbody>
        ${RES.map(r => {
          const ce = eng.techCost(mine, 'ext', r), cp = eng.techCost(mine, 'proc', r);
          return `<tr><td class="r-${r}">${RK[r]}</td><td class="n">${eng.price(mine, r)}</td>
          <td>${mine.ext[r]}단계 ${ce === null ? '<span class="muted">최대</span>' : `<button type="button" class="small" data-k="ext" data-r="${r}" ${eng.avail(mine) < ce ? 'disabled' : ''}>+1 (${ce})</button>`}</td>
          <td>${mine.proc[r]}단계 ${cp === null ? '<span class="muted">최대</span>' : `<button type="button" class="small" data-k="proc" data-r="${r}" ${eng.avail(mine) < cp ? 'disabled' : ''}>+1 (${cp})</button>`}</td></tr>`;
        }).join('')}</tbody></table></div>
        <div class="btnrow"><button type="button" class="primary" id="tdone">완료</button><span class="muted">보유 ${mine.gold}골드</span></div>`);
      $('#action').querySelectorAll('[data-k]').forEach(b => b.onclick = () => sendAct({ type: 'buyTech', kind: b.dataset.k, res: b.dataset.r }).then(r => r.ok || toast(r.msg)));
      $('#tdone').onclick = () => done(true);
      break;
    }
    case 'negotiate': {
      setAction(`<h2>협상 · 생산과 운송 전</h2><p>지금 운송하면 수출이 막히는 내 자원: ${blockedSummary() || '없음'}</p>
        <p class="muted">항구·철도 이용권, 창고 자원, 골드를 다른 나라와 거래할 수 있습니다. 막힌 프로빈스를 지도에서 누르면 필요한 이용권이 보입니다.</p>
        <div class="btnrow"><button type="button" id="ntrade">거래 열기</button><button type="button" class="primary" id="ngo">준비 완료 (생산·운송 진행)</button></div>
        ${waitingFor.length ? `<p class="muted">아직 결정 중: ${waitingFor.join(', ')}</p>` : ''}`);
      $('#ntrade').onclick = () => openTrade(); $('#ngo').onclick = () => done(true);
      break;
    }
    case 'passage': {
      const o = eng.N(p.from);
      setAction(`<h2>${o.name}의 ${p.retry ? '재제안' : '제안'}</h2>
        <p>${o.name}이(가) <b>이번 회담 동안 당신의 항구·철도 이용권</b>을 <b>${p.offer}골드</b>에 사고 싶어 합니다.</p>
        <p class="muted">${o.name}이(가) 이 경로로 내보내려는 자원 가치는 약 ${p.value}골드입니다${p.others.length ? ` (다른 나라 이용권도 함께 필요: ${p.others.map(eng.nm).join(', ')})` : ''}.</p>
        <div class="btnrow"><button type="button" class="primary" id="pyes">수락</button><button type="button" id="pno">거절</button></div>`);
      $('#pyes').onclick = () => done(true); $('#pno').onclick = () => done(false);
      break;
    }
    case 'sale': {
      setAction(`<h2>판매</h2>${transportTable()}<p>창고 자원 중 팔 만큼 정하세요. 남긴 자원은 이월되고, 실제로 파는 회담의 단가가 적용됩니다.</p>
        <div class="scroll"><table><thead><tr><th>자원</th><th class="n">창고</th><th class="n">단가</th><th>판매량</th></tr></thead><tbody>
        ${RES.map(r => `<tr><td class="r-${r}">${RK[r]}</td><td class="n">${mine.wh[r]}</td><td class="n">${eng.price(mine, r)}</td><td><input type="number" id="sell-${r}" min="0" max="${mine.wh[r]}" value="${mine.wh[r]}" aria-label="${RK[r]} 판매량"></td></tr>`).join('')}
        </tbody></table></div><p id="sellsum" class="num"></p>
        <div class="btnrow"><button type="button" class="primary" id="sgo">판매하고 기본 수입 받기</button></div>`);
      const q = () => Object.fromEntries(RES.map(r => [r, Math.max(0, Math.min(mine.wh[r], Math.floor(+$('#sell-' + r).value || 0)))]));
      const upd = () => { $('#sellsum').textContent = `판매 수입 ${sum(RES.map(r => q()[r] * eng.price(mine, r)))}골드 + 기본 수입 ${S.cfg.income}골드`; };
      RES.forEach(r => $('#sell-' + r).oninput = upd); upd();
      $('#sgo').onclick = () => done(q());
      break;
    }
    case 'bankrupt': {
      setAction(`<h2>식민회사 부도</h2><p>골드가 가장 많은 당신이 산출 프로빈스 하나를 팔아야 합니다. 나머지 나라가 경매하고 낙찰대금은 당신이 받습니다. 지도의 점선 칸을 눌러도 됩니다.</p>
        <div class="btnrow">${p.cands.map(id => `<button type="button" data-q="${id}">${esc(P[id].name)} (${resChips(P[id].prod)}${P[id].port ? ', 항구' : ''})</button>`).join('')}</div>`);
      $('#action').querySelectorAll('[data-q]').forEach(b => b.onclick = () => done(b.dataset.q));
      break;
    }
    case 'cession': {
      const most = eng.N(p.most);
      setAction(`<h2>식민지 양도</h2><p>프로빈스가 가장 적은 당신은 ${most.name}의 프로빈스 하나를 양도받을 수 있습니다. 산출 자원 수×3(항구는 ×6) 골드를 ${most.name}에게 냅니다.</p>
        <div class="btnrow">${p.cands.map(id => { const c = eng.cessionCost(P[id]); return `<button type="button" data-q="${id}" ${c > eng.avail(mine) ? 'disabled' : ''}>${esc(P[id].name)} · 산출 ${eng.baseOut(P[id])}개×${P[id].port ? 6 : 3} = ${c}골드</button>`; }).join('')}</div>
        <div class="btnrow"><button type="button" id="cskip">양도받지 않음</button><span class="muted">보유 ${mine.gold}골드</span></div>`);
      $('#action').querySelectorAll('[data-q]').forEach(b => b.onclick = () => done(b.dataset.q));
      $('#cskip').onclick = () => done(null);
      break;
    }
  }
}

/* ---------- 받은·보낸 거래 제안 (사람끼리) ---------- */
function renderOffers() {
  const box = $('#offers');
  const list = (S.offers || []).filter(o => o.to === me || o.from === me);
  if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
  const desc = (sd, owner) => {
    const a = []; if (sd.gold) a.push(`${sd.gold}골드`); RES.forEach(r => sd.res[r] && a.push(`${RK[r]} ${sd.res[r]}`)); if (sd.all) a.push(`${owner.name} 항구·철도 이용권`);
    return a.join(', ') || '없음';
  };
  box.hidden = false;
  box.innerHTML = '<h2>거래 제안</h2>' + list.map(o => {
    const from = eng.N(o.from), to = eng.N(o.to);
    const body = `${from.name} 줌: ${desc(o.give, from)}<br>${to.name} 줌: ${desc(o.get, to)}${o.give.all || o.get.all ? `<br><span class="muted">이용권 ~${o.until}회담</span>` : ''}`;
    return o.to === me
      ? `<div class="offer"><b>${from.name}의 제안</b><div>${body}</div><div class="btnrow"><button type="button" class="primary small" data-oy="${o.id}">수락</button><button type="button" class="small" data-on="${o.id}">거절</button></div></div>`
      : `<div class="offer"><b>${to.name}에게 보낸 제안</b> <span class="muted">응답 대기</span><div>${body}</div><div class="btnrow"><button type="button" class="small" data-oc="${o.id}">취소</button></div></div>`;
  }).join('');
  box.querySelectorAll('[data-oy]').forEach(b => b.onclick = () => sendAct({ type: 'offerReply', id: +b.dataset.oy, accept: true }).then(r => r.ok || toast(r.msg)));
  box.querySelectorAll('[data-on]').forEach(b => b.onclick = () => sendAct({ type: 'offerReply', id: +b.dataset.on, accept: false }));
  box.querySelectorAll('[data-oc]').forEach(b => b.onclick = () => sendAct({ type: 'offerCancel', id: +b.dataset.oc }));
}

/* ---------- 지도 조작 ---------- */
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
  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, p.x, p.y);
  }, { passive: false });
  svg.addEventListener('click', e => {
    if (moved) { moved = false; return; }
    const id = e.target.dataset && e.target.dataset.id;
    if (!id || !S) return;
    const p = S.pending[me];
    if (p && (p.type === 'bundle' || p.type === 'bankrupt') && p.cands.includes(id)) { answer(id); return; }
    ui.sel = ui.sel === id ? null : id;
    render();
  });
  svg.addEventListener('pointermove', e => {
    const id = e.target.dataset && e.target.dataset.id;
    if (!id || drag || !S) { tip.hidden = true; return; }
    const p = P[id];
    const prod = !eng.revealed(p.region) ? '미공개 구획' : RES.filter(r => p.prod[r]).map(r => `<span class="r-${r}">${RK[r]} ${p.prod[r]}</span>`).join(' ') || (p.desert ? '사막' : '생산 없음');
    tip.innerHTML = `<b>${esc(p.name)}</b> <span class="muted">${REG[p.region].name}</span><br>${p.owner ? `<span style="color:${eng.N(p.owner).color};font-weight:700">${eng.nm(p.owner)}</span>` : '미소유'} · ${prod}${eng.revealed(p.region) && eng.isPort(p.id) ? ' · 항구' : ''}`;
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

/* ================= 모달 ================= */
function openModal(html, kind = '') { $('#modalBody').innerHTML = html; $('#modal').hidden = false; $('#modal').dataset.kind = kind; }
function closeModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; $('#modal').dataset.kind = ''; if (S) maybeShowEvent(); }

/* ---------- 거래창 ---------- */
const emptySide = () => ({ gold: 0, res: { wood: 0, rubber: 0, gem: 0 }, all: false });
function openTrade() {
  if (!S || S.phase === 'end' || !eng.N(me)) return;
  const others = S.nations.filter(n => n.id !== me);
  if (!ui.trade || !others.some(n => n.id === ui.trade.partner)) ui.trade = { partner: others[0].id, give: emptySide(), get: emptySide(), dur: 0 };
  ui.tradeMsg = '';
  drawTrade();
}
function sideHtml(key, owner) {
  const sd = ui.trade[key];
  const provs = S.provs.filter(p => p.owner === owner.id);
  const nPort = provs.filter(p => p.port).length;
  return `<div class="side2"><h3>${key === 'give' ? '내가 주는 것' : `${owner.name}이(가) 주는 것`}</h3>
    <div class="tline">골드 <input type="number" min="0" max="${eng.avail(owner)}" value="${sd.gold}" id="${key}-gold" aria-label="골드"> <span class="muted">/ 가용 ${eng.avail(owner)}</span></div>
    <div class="tline">${RES.map(r => `<label class="r-${r}">${RK[r]} <input type="number" min="0" max="${owner.wh[r]}" value="${sd.res[r]}" id="${key}-${r}" ${owner.wh[r] ? '' : 'disabled'}></label>`).join(' ')}</div>
    <div class="muted" style="font-size:13px">창고 보유 ${resChips(owner.wh, true)} (팔지 않고 보관 중인 자원만 거래할 수 있습니다)</div>
    <div class="tline" style="margin-top:8px"><button type="button" class="toggle ${sd.all ? 'on' : ''}" data-t="${key}" ${provs.length ? '' : 'disabled'}>항구·철도 이용권</button>
    <span class="muted" style="font-size:13px">${provs.length ? `${owner.name}의 모든 항구(${nPort})와 철도(${provs.length}칸)를 기간 동안 이용` : '영토 없음'}</span></div></div>`;
}
function readTrade() {
  const T = ui.trade;
  ['give', 'get'].forEach(k => {
    const g = $('#' + k + '-gold'); if (g) T[k].gold = Math.max(0, Math.floor(+g.value || 0));
    RES.forEach(r => { const el = $('#' + k + '-' + r); if (el) T[k].res[r] = Math.max(0, Math.floor(+el.value || 0)); });
  });
  const d = $('#tdur'); if (d) T.dur = +d.value;
}
function drawTrade() {
  const T = ui.trade, mine = eng.N(me), pa = eng.N(T.partner);
  const others = S.nations.filter(n => n.id !== me);
  openModal(`<h2>거래</h2>
    <div class="tline">상대 ${others.map(n => `<button type="button" class="toggle ${n.id === T.partner ? 'on' : ''}" data-pa="${n.id}" style="border-left:6px solid ${n.color}">${n.name}${n.human ? '' : ' (AI)'}</button>`).join('')}</div>
    <div class="trade">${sideHtml('give', mine)}${sideHtml('get', pa)}</div>
    <div class="tline" style="margin-top:10px">이용권 기간 <select id="tdur">
      <option value="0" ${T.dur === 0 ? 'selected' : ''}>이번 회담 종료까지</option>
      <option value="1" ${T.dur === 1 ? 'selected' : ''}>다음 회담 종료까지</option>
      <option value="9" ${T.dur === 9 ? 'selected' : ''}>게임 끝까지</option></select>
      ${S.phase === 'sale' || S.phase === 'transport' ? '<span class="muted">이번 회담 운송은 이미 끝났습니다</span>' : ''}</div>
    <p class="muted" style="font-size:13px">${pa.human ? '사람 플레이어에게는 제안이 전달되고, 상대가 수락하면 거래됩니다.' : 'AI는 받는 가치와 주는 가치를 따져 바로 답합니다.'}</p>
    ${ui.tradeMsg ? `<div class="eval">${ui.tradeMsg}</div>` : ''}
    <div class="btnrow" style="margin-top:12px"><button type="button" class="primary" id="tsend">제안하기</button><button type="button" id="tclose">닫기</button></div>`, 'trade');
  const body = $('#modalBody');
  body.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => { ui.trade = { partner: b.dataset.pa, give: emptySide(), get: emptySide(), dur: T.dur }; ui.tradeMsg = ''; drawTrade(); });
  body.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { readTrade(); T[b.dataset.t].all = !T[b.dataset.t].all; ui.tradeMsg = ''; drawTrade(); });
  $('#tclose').onclick = closeModal;
  $('#tsend').onclick = () => {
    readTrade();
    sendAct({ type: 'trade', to: T.partner, give: T.give, get: T.get, dur: T.dur }).then(r => {
      ui.tradeMsg = `<b>${esc(r.msg || (r.ok ? '완료' : '실패'))}</b>${r.detail ? `<br><span class="muted">${esc(r.detail)}</span>` : ''}`;
      if (r.ok) { T.give = emptySide(); T.get = emptySide(); }
      if ($('#modal').dataset.kind === 'trade') drawTrade();
    });
  };
}

/* ---------- 기록·규칙 ---------- */
function showStats() {
  if (!S) return;
  const ns = S.nations;
  const rows = S.stats.map(s => `<tr><td>${s.round}</td><td>${s.region}</td><td>${s.event || '-'}</td><td class="n">${s.auctions}</td>
    ${ns.map(n => `<td class="n">${s.goldAfter[n.id] ?? '-'}</td>`).join('')}
    ${ns.map(n => `<td class="n">${(s.stuck[n.id] || 0) + (s.discarded[n.id] || 0)}</td>`).join('')}
    <td class="n">${s.ms ? Math.round(s.ms / 1000) + '초' : '진행 중'}</td></tr>`).join('');
  openModal(`<h2>테스트 기록</h2>
    <p class="muted">기획서의 조정 지표: 경매 후 남은 골드, 수출 실패량(산지 잔류+폐기), 구획당 소요 시간. 지도 #${S.seed}</p>
    <div class="scroll"><table><thead><tr><th>회담</th><th>구획</th><th>이벤트</th><th class="n">경매</th>
    ${ns.map(n => `<th class="n">${n.short} 경매후</th>`).join('')}${ns.map(n => `<th class="n">${n.short} 실패</th>`).join('')}<th class="n">시간</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="9" class="muted">아직 기록이 없습니다</td></tr>'}</tbody></table></div>
    <h3>현재 골드</h3>
    <div>${ns.map(n => `<div style="display:flex;gap:8px;align-items:center;margin:3px 0"><span style="width:5em">${n.name}</span><span style="height:18px;background:${n.color};width:${Math.max(2, n.gold / Math.max(1, ...ns.map(x => x.gold)) * 70)}%;border-radius:4px"></span><b class="num">${n.gold}</b></div>`).join('')}</div>
    <div class="btnrow" style="margin-top:12px"><button type="button" id="scopy">기록 복사 (CSV)</button><button type="button" class="primary" id="sclose">닫기</button></div>`, 'stats');
  $('#sclose').onclick = closeModal;
  $('#scopy').onclick = async () => {
    const head = ['지도번호', '회담', '구획', '이벤트', '경매수', ...ns.map(n => n.name + '_경매후골드'), ...ns.map(n => n.name + '_수출실패'), '소요초'];
    const csv = [head.join(',')].concat(S.stats.map(s => [S.seed, s.round, s.region, s.event || '', s.auctions, ...ns.map(n => s.goldAfter[n.id] ?? ''), ...ns.map(n => (s.stuck[n.id] || 0) + (s.discarded[n.id] || 0)), s.ms ? Math.round(s.ms / 1000) : ''].join(','))).join('\n');
    try { await navigator.clipboard.writeText(csv); $('#scopy').textContent = '복사됨'; } catch { $('#scopy').textContent = '복사 실패'; }
  };
}
function showRules() {
  openModal(`<div class="rules"><h2>규칙 요약</h2>
    <p>영국·프랑스·독일·포르투갈 중 한 나라를 맡아 여섯 차례 회담 뒤 골드가 가장 많으면 승리합니다. 3인·4인으로 할 수 있고, 빈자리는 AI가 맡습니다.</p>
    <h3>한 회담의 순서</h3>
    <ol><li><b>지도·이벤트 공개</b> — 현재 구획의 철도·항구·산출량이 공개되고 이벤트 카드 한 장을 뽑습니다.</li>
    <li><b>프로빈스 경매</b> — 미소유 프로빈스 하나가 무작위로 공개되고, 의장은 변을 공유하는 미소유 프로빈스 하나를 묶을 수 있습니다. 시작가 0, 의장도 입찰 가능. 아무도 입찰하지 않으면 의장이 무료로 가져갑니다.</li>
    <li><b>기술 업그레이드</b> — 채취(생산 +1), 가공(단가 +1). 모든 플레이어가 동시에 정합니다.</li>
    <li><b>협상</b> — 생산·운송 전 거래 시간. 모두 [준비 완료]를 누르면 넘어갑니다.</li>
    <li><b>자원 생산</b> — 산출은 항상 그 프로빈스 소유자의 것입니다(산출 담보 거래 금지).</li>
    <li><b>의무 운송</b> — 철도와 항구를 소유나 이용권으로 쓸 수 있으면 창고로 보냅니다. 남은 산지 재고에 보관 한도를 적용합니다.</li>
    <li><b>판매와 기본 수입</b> — 창고에서 원하는 만큼 팔고 나머지는 이월합니다.</li></ol>
    <h3>거래</h3>
    <p>상단 [거래]로 언제든 골드, 창고에 보관 중인 자원, 항구·철도 이용권을 주고받을 수 있습니다. 이용권을 얻으면 정한 기간 동안 그 나라의 모든 항구와 철도를 쓸 수 있습니다. 사람 플레이어에게는 제안이 전달되고, AI는 바로 답합니다. 최고 입찰액은 묶여 있어 거래에 쓸 수 없습니다.</p>
    <h3>매판 달라지는 지도</h3>
    <p>철도·항구·산출량은 게임마다 규칙 안에서 새로 만들어집니다: 모든 칸이 철도로 항구까지 이어짐, 철도 104~116구간·칸당 1~4개, 항구 28~32곳(구획마다 2곳 이상, 사막 항구 2곳 이상), 산출량 총량은 기본 지도의 ±20%. 지도 번호가 같으면 같은 지도입니다. 아직 열리지 않은 구획은 회색으로 가려집니다.</p>
    <h3>회담 이벤트</h3>
    <p>공용 10종과 구획 전용 3종(북아프리카 아가디르 위기, 나일 분지 파쇼다 대치, 남아프리카 다이아몬드 탐사권) 중 한 장. 동률 등으로 대상을 정할 수 없으면 버리고 다시 뽑습니다. 첫 회담에는 식민회사 부도·외교부채·식민지 양도를 뽑지 않습니다.</p>
    <h3>임시 세칙</h3>
    <ul><li>식민회사 부도: 매도국에 산출 프로빈스가 없으면 카드 교체, 아무도 입찰하지 않으면 매각 무산.</li>
    <li>극심한 말라리아: 현재 구획과 이미 소유된 칸 중 산출이 있는 칸 2곳.</li>
    <li>식민지 양도: 산출 자원 수(기술 보너스 제외) × 3, 항구는 × 6.</li>
    <li>입찰은 순서대로 돌며 포기한 나라는 빠집니다. 미소유 프로빈스는 통과할 수 없습니다. 보관 한도를 넘으면 신규 생산분부터 폐기합니다. 동점은 공동 승리로 표시합니다.</li>
    <li>멀티: 연결이 90초 넘게 끊긴 자리는 AI가 대신 진행하고, 다시 접속하면 돌려받습니다. 방장은 [AI에게 맡기기]로 바로 넘길 수 있습니다.</li></ul>
    <div class="btnrow"><button type="button" class="primary" id="rclose">닫기</button></div></div>`, 'rules');
  $('#rclose').onclick = closeModal;
}

/* ================= 처음 화면 · 로비 ================= */
const inputStyle = 'padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--panel);font-size:16px';
function showHome() {
  const params = new URLSearchParams(location.search);
  const code = (params.get('room') || '').toUpperCase();
  const server = hasServer();
  const name = store.get('africa.name') || '';
  openModal(`<h2>아프리카 회담</h2>
    <div class="home">
      <section><h3>혼자 하기</h3><p class="muted">나머지 나라는 AI가 맡습니다. 서버 없이 이 브라우저에서 진행됩니다.</p>
        <button type="button" class="primary" id="hsolo">혼자 하기</button></section>
      <section><h3>여럿이 하기</h3>
        ${server ? `<div class="tline">이름 <input id="hname" value="${esc(name)}" maxlength="16" placeholder="표시할 이름" style="${inputStyle};width:12em"></div>
        <div class="tline"><button type="button" class="primary" data-mk="4">4인 방 만들기</button><button type="button" class="primary" data-mk="3">3인 방 만들기</button></div>
        <div class="tline">방 코드 <input id="hcode" value="${esc(code)}" maxlength="4" placeholder="ABCD" style="${inputStyle};width:6em;text-transform:uppercase"><button type="button" id="hjoin">참가</button></div>`
        : '<p class="muted">여럿이 하기는 게임 서버 주소(예: Render에 배포한 사이트)에서 열어야 합니다. 지금은 파일이나 미리보기로 열려 있어 혼자 하기만 됩니다.</p>'}
      </section></div>`, 'home');
  $('#hsolo').onclick = showSoloSetup;
  if (!server) return;
  const nm = () => { const v = $('#hname').value.trim() || '플레이어'; store.set('africa.name', v); return v; };
  $('#modalBody').querySelectorAll('[data-mk]').forEach(b => b.onclick = () => goMulti({ t: 'create', mode: +b.dataset.mk, name: nm() }));
  $('#hjoin').onclick = () => {
    const c = $('#hcode').value.trim().toUpperCase(); if (c.length !== 4) { $('#hcode').focus(); return; }
    goMulti({ t: 'join', code: c, name: nm(), token: store.get('africa.room') === c ? store.get('africa.token') : null });
  };
}
function goMulti(first) {
  mode = 'multi'; S = null; eng = null; ui.focused = false; ui.seenEvent = null; ui.actionSig = '';
  if (ws) { ws.onclose = null; ws.close(); }
  connect(first).catch(e => toast(e.message));
}
function showLobby() {
  const r = ui.room, you = ui.you;
  const link = location.origin + location.pathname + '?room=' + r.code;
  const seatOf = id => r.seats.find(s => s.nation === id);
  const full = r.seats.length >= r.mode;
  const cards = NATIONS.map(n => {
    const s = seatOf(n.id);
    let body, btn = '';
    if (s) {
      body = s.ai ? 'AI' : esc(s.name) + (s.host ? ' · 방장' : '') + (s.nation === you.nation ? ' (나)' : '');
      if (s.ai && you.host) btn = `<button type="button" class="small" data-rm="${n.id}">AI 빼기</button>`;
      if (s.ai && !you.host) btn = '';
      if (s.ai && s.nation !== you.nation) btn += ` <button type="button" class="small" data-pick="${n.id}">이 나라로 바꾸기</button>`;
    } else {
      body = '<span class="muted">빈자리</span>';
      btn = `<button type="button" class="small" data-pick="${n.id}">이 나라 맡기</button>${you.host && !full ? ` <button type="button" class="small" data-ai="${n.id}">AI 추가</button>` : ''}`;
    }
    return `<div class="seat" style="--c:${n.color}"><b>${n.name}</b><div>${body}</div><div class="btnrow">${btn}</div></div>`;
  }).join('');
  openModal(`<h2>방 ${r.code} · ${r.mode}인</h2>
    <p>친구에게 방 코드 <b>${r.code}</b>나 이 링크를 보내세요: <span class="mono">${esc(link)}</span> <button type="button" class="small" id="lcopy">링크 복사</button></p>
    <div class="seats">${cards}</div>
    <p class="muted">${r.seats.length}/${r.mode}자리 · ${r.mode === 3 ? '3인전에서는 한 나라가 비어 있습니다.' : '네 나라를 모두 채워야 합니다.'} 사람이 부족하면 방장이 빈자리에 AI를 넣으세요.</p>
    ${you.host ? `<div class="tline">인원 <button type="button" class="toggle ${r.mode === 4 ? 'on' : ''}" data-mode="4">4인</button><button type="button" class="toggle ${r.mode === 3 ? 'on' : ''}" data-mode="3">3인</button>
      &nbsp; AI 속도 ${[[900, '느리게'], [500, '보통'], [250, '빠르게'], [0, '즉시']].map(([v, l]) => `<button type="button" class="toggle ${r.speed === v ? 'on' : ''}" data-sp="${v}">${l}</button>`).join('')}</div>
      <div class="tline">지도 번호 <input type="number" id="lseed" value="${r.seed || ''}" placeholder="비우면 무작위" style="${inputStyle};width:10em"><button type="button" class="small" id="lseedgo">적용</button></div>
      <div class="btnrow"><button type="button" class="primary" id="lstart" ${full ? '' : 'disabled'}>게임 시작</button><button type="button" id="lfill" ${full ? 'disabled' : ''}>빈자리 모두 AI로 채우기</button><button type="button" id="lleave">나가기</button></div>`
      : `<p><b>방장이 시작하기를 기다리는 중입니다.</b></p><div class="btnrow"><button type="button" id="lleave">나가기</button></div>`}`, 'lobby');
  const body = $('#modalBody');
  $('#lcopy').onclick = () => navigator.clipboard.writeText(link).then(() => { $('#lcopy').textContent = '복사됨'; }, () => toast('복사하지 못했습니다'));
  body.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => wsSend({ t: 'pick', nation: b.dataset.pick }));
  body.querySelectorAll('[data-ai]').forEach(b => b.onclick = () => wsSend({ t: 'addAI', nation: b.dataset.ai }));
  body.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => wsSend({ t: 'removeAI', nation: b.dataset.rm }));
  body.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => wsSend({ t: 'mode', mode: +b.dataset.mode }));
  body.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => wsSend({ t: 'options', speed: +b.dataset.sp, seed: r.seed }));
  const sg = $('#lseedgo'); if (sg) sg.onclick = () => wsSend({ t: 'options', speed: r.speed, seed: Math.floor(+$('#lseed').value) || null });
  const st = $('#lstart'); if (st) st.onclick = () => wsSend({ t: 'start' });
  const fl = $('#lfill'); if (fl) fl.onclick = () => { for (let i = r.seats.length; i < r.mode; i++) wsSend({ t: 'addAI' }); };
  $('#lleave').onclick = () => { store.set('africa.room', ''); mode = null; if (ws) { ws.onclose = null; ws.close(); } history.replaceState(null, '', location.pathname); showHome(); };
}
function showSoloSetup() {
  let pick = 'UK', count = 4, speed = 250, seed = '';
  const c = JSON.parse(JSON.stringify(E.DEFAULT_CFG));
  const draw = () => {
    openModal(`<h2>혼자 하기</h2>
      <p>맡을 국가를 고르세요. 나머지는 AI가 맡습니다.</p>
      <div class="picker">${NATIONS.map(n => `<button type="button" data-n="${n.id}" class="${n.id === pick ? 'on' : ''}" style="--c:${n.color}">${n.name}</button>`).join('')}</div>
      <div class="tline" style="margin-top:12px">인원 <button type="button" class="toggle ${count === 4 ? 'on' : ''}" data-c="4">4인</button><button type="button" class="toggle ${count === 3 ? 'on' : ''}" data-c="3">3인</button>
      &nbsp; AI 속도 ${[[600, '느리게'], [250, '보통'], [80, '빠르게'], [0, '즉시']].map(([v, l]) => `<button type="button" class="toggle ${speed === v ? 'on' : ''}" data-s="${v}">${l}</button>`).join('')}</div>
      <div class="tline" style="margin-top:10px">지도 번호 <input type="number" id="c-seed" value="${seed}" placeholder="비우면 무작위" style="${inputStyle};width:11em"> <span class="muted" style="font-size:13px">같은 번호면 같은 철도·항구·산출량</span></div>
      <details style="margin-top:10px"><summary>경제 수치 조정 (테스트용)</summary>
      <div class="cfg" style="margin-top:8px">
        <label>시작 골드 <input type="number" id="c-start" value="${c.startGold}" min="0"></label>
        <label>기본 수입 <input type="number" id="c-inc" value="${c.income}" min="0"></label>
        ${RES.map(r => `<label>${RK[r]} 단가 <input type="number" id="c-p-${r}" value="${c.price[r]}" min="0"></label>`).join('')}
        <label>최소 호가 <input type="number" id="c-min" value="${c.minRaise}" min="1"></label>
        <label>보관 한도 기본값 <input type="number" id="c-cap" value="${c.capBase}" min="0"></label>
        <label>가공 비용 (쉼표) <input type="text" id="c-proc" value="${c.procCost.join(',')}" style="width:7em;${inputStyle}"></label>
        <label>채취 비용 (쉼표) <input type="text" id="c-ext" value="${c.extCost.join(',')}" style="width:7em;${inputStyle}"></label>
        <label>미소유 지역 통과 허용 <input type="checkbox" id="c-pass" ${c.unownedPassable ? 'checked' : ''}></label>
      </div></details>
      <div class="btnrow" style="margin-top:14px"><button type="button" class="primary" id="go">게임 시작</button><button type="button" id="back">뒤로</button></div>`, 'solo');
    const body = $('#modalBody');
    const read = () => {
      const g = (id, d) => { const v = Math.floor(+$('#' + id).value); return Number.isFinite(v) ? v : d; };
      c.startGold = g('c-start', 30); c.income = g('c-inc', 5); c.minRaise = Math.max(1, g('c-min', 1)); c.capBase = g('c-cap', 2);
      RES.forEach(r => c.price[r] = g('c-p-' + r, c.price[r]));
      const arr = (id, d) => { const a = $('#' + id).value.split(',').map(x => Math.floor(+x)).filter(x => Number.isFinite(x) && x >= 0); return a.length ? a : d; };
      c.procCost = arr('c-proc', c.procCost); c.extCost = arr('c-ext', c.extCost);
      c.unownedPassable = $('#c-pass').checked; seed = $('#c-seed').value;
    };
    body.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { read(); pick = b.dataset.n; draw(); });
    body.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { read(); count = +b.dataset.c; draw(); });
    body.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { read(); speed = +b.dataset.s; draw(); });
    $('#go').onclick = () => { read(); const sv = Math.floor(+seed); closeModal(); if (ws) { ws.onclose = null; ws.close(); ws = null; } history.replaceState(null, '', location.pathname); startSolo(c, pick, count, speed, sv > 0 ? sv : 1 + Math.floor(Math.random() * 999999)); };
    $('#back').onclick = showHome;
  };
  draw();
}

$('#btnTrade').onclick = openTrade;
$('#btnStats').onclick = showStats;
$('#btnRules').onclick = showRules;
$('#btnNew').onclick = showHome;

// 시작: 빈 지도를 그리고 처음 화면을 띄운다. 멀티 방에 있던 중이면 다시 접속한다
{
  const preview = E.createEngine({});
  preview.newGame({ seats: NATIONS.map(n => ({ nation: n.id })), seed: 1, speed: 0 });
  preview.state.preview = true;
  eng = preview; me = null; setState(preview.state);
  setAction('<h2>준비</h2><p>처음 화면에서 혼자 하기 또는 여럿이 하기를 고르세요.</p>');
  const code = new URLSearchParams(location.search).get('room');
  if (hasServer() && code && store.get('africa.room') === code.toUpperCase() && store.get('africa.token')) goMulti({ t: 'join', code: code.toUpperCase(), token: store.get('africa.token'), name: store.get('africa.name') });
  else showHome();
}
}
