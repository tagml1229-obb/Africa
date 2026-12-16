// 아프리카 회담 게임 엔진: 규칙·진행·AI. 화면(DOM)을 쓰지 않아 브라우저(혼자 하기)와 서버(멀티)가 함께 쓴다.
// 사람 플레이어의 결정은 ask()로 pending에 올리고, answer 행동이 오면 이어서 진행한다.
// 필요: 전역 MAP(map-data.js), MapGen(mapgen.js)
const AfricaEngine = (() => {
  'use strict';
  const RES = ['wood', 'rubber', 'gem'];
  const RK = { wood: '목재', rubber: '고무', gem: '보석' };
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
  const COMMON_EVENTS = ['landing', 'bankrupt', 'resistance', 'machine', 'boom', 'malaria', 'debt', 'suez', 'desert', 'cession'];
  const SPECIAL_EVENTS = { N: 'agadir', L: 'fashoda', S: 'diamond' };
  // 첫 회담에는 골드·영토 순위가 모두 같아 의미가 없는 카드는 덱에 남겨 두고 뽑지 않는다
  const NOT_FIRST_ROUND = ['bankrupt', 'debt', 'cession'];
  const EVENT_INFO = {
    landing: ['임시 선착장', '이번 회담 동안 현재 구획의 모든 해안 프로빈스가 항구로 기능한다. 다른 나라가 이용할 때는 일반 항구와 같은 이용권 규칙을 적용한다.'],
    bankrupt: ['식민회사 부도', '골드가 가장 많은 나라가 자원이 산출되는 자기 프로빈스 하나를 골라 나머지 나라에게 경매한다. 낙찰대금은 매도자가 받는다.'],
    resistance: ['원주민 저항', '현재 구획의 철도 한 구간을 이번 회담 동안 쓸 수 없다. 다른 경로가 있으면 우회할 수 있다.'],
    machine: ['새로운 추출기계', '모든 나라의 고무 채취 기술이 영구히 1단계 오른다. 이미 최대 단계였던 나라는 대신 10골드를 받는다.'],
    boom: ['건설 붐', '이번 회담 동안 목재 판매가격이 개당 2골드 오른다. 창고에 비축한 목재도 이번 회담에 팔면 인상된 단가를 받는다.'],
    malaria: ['극심한 말라리아', '지정된 프로빈스는 이번 회담에 자원을 생산하지 않는다. 산지의 기존 재고는 경로가 있으면 평소처럼 반출한다.'],
    debt: ['외교부채', '골드가 가장 적은 나라는 이번 회담 동안 골드가 가장 많은 나라의 철도와 항구를 무료로 이용한다. 제3국 시설은 따로 확보해야 한다.'],
    suez: ['수에즈 운하 개통', '알렉산드리아 소유자는 이번 회담 동안 모든 나라의 철도와 항구를 이용한다. 다른 나라도 소유자에게 5골드를 한 번 내면 같은 권리를 얻고, 소유자는 거절할 수 없다. 시작 시 알렉산드리아가 미소유면 이번 회담 동안 모두 무료로 이용한다.'],
    desert: ['사막의 전설', '회담 종료 시 보유한 사막 프로빈스 1개당 1골드를 받는다. 이번 회담에 낙찰받은 사막도 포함한다.'],
    cession: ['식민지 양도', '프로빈스가 가장 적은 나라는 가장 많은 나라의 프로빈스 하나를 지목해 양도받을 수 있다. 산출 자원 수의 3배(항구는 6배) 골드를 기존 소유자에게 지급한다. 예: 고1·보2면 3개×3 = 9골드.'],
    agadir: ['아가디르 위기', '회담 종료 시 북아프리카 프로빈스 수를 비교해 단독 1위는 10골드, 공동 1위는 각자 5골드를 받는다.'],
    fashoda: ['파쇼다 대치', '이번 회담의 경매가 끝난 직후 수드 소유자는 남은 회담 동안 나일 분지의 모든 철도와 항구를 자유롭게 이용한다.'],
    diamond: ['다이아몬드 탐사권', '이번 회담의 생산 단계에 남아프리카의 보석 산지마다 보석 산출량이 1개씩 늘어난다.'],
  };

  const rnd = n => Math.floor(Math.random() * n);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sum = a => a.reduce((x, y) => x + y, 0);
  const r1 = x => Math.round(x * 10) / 10;
  const ADJ = {};
  MAP.provs.forEach(p => { ADJ[p.id] = []; });
  MAP.edges.forEach(([a, b]) => { ADJ[a].push(b); ADJ[b].push(a); });

  function createEngine(io = {}) {
    const update = () => io.update && io.update();
    const sleep = ms => (io.sleep ? io.sleep(ms) : new Promise(r => setTimeout(r, ms)));
    let S = null, P = {};
    const RAIL = {};
    const resolvers = {};

    function index() {
      P = Object.fromEntries(S.provs.map(p => [p.id, p]));
      MAP.provs.forEach(p => { RAIL[p.id] = []; });
      (S.railEdges || []).forEach(([a, b]) => { RAIL[a].push(b); RAIL[b].push(a); });
    }

    /* ---------- 상태 도우미 ---------- */
    const N = id => S.nations.find(n => n.id === id);
    const nm = id => id ? N(id).name : '미소유';
    const ev = id => S.event && S.event.id === id;
    const curRegion = () => S.round && S.round <= ROUNDS ? S.order[S.round - 1] : null;
    const revealed = reg => !S.preview && S.order.indexOf(reg) < S.round;
    const provByName = name => S.provs.find(p => p.name === name);
    const isPort = pid => P[pid].port || (ev('landing') && P[pid].coastal && P[pid].region === curRegion());
    const railBlocked = (a, b) => ev('resistance') && ((S.event.blocked[0] === a && S.event.blocked[1] === b) || (S.event.blocked[0] === b && S.event.blocked[1] === a));
    const railNb = q => RAIL[q].filter(nb => !railBlocked(q, nb));
    const price = (n, res) => S.cfg.price[res] + n.proc[res] + (res === 'wood' && ev('boom') ? 2 : 0);
    const phaseBefore = ph => PH_ORDER.indexOf(S.phase) < PH_ORDER.indexOf(ph);
    const avail = n => n.gold - (S.auction && S.auction.high === n.id ? S.auction.bid : 0);
    const baseOut = p => sum(Object.values(p.prod));
    const cessionCost = p => baseOut(p) * (p.port ? 6 : 3);
    const provCount = n => S.provs.filter(p => p.owner === n.id).length;
    function log(msg, cls) { S.log.push({ msg, cls }); if (S.log.length > 500) S.log.splice(0, S.log.length - 500); }

    /* ---------- 새 게임 ---------- */
    // seats: [{nation:'UK', human:true, player:'이름'}] 3~4개
    function newGame({ cfg = DEFAULT_CFG, seats, seed, speed = 400 }) {
      const gen = MapGen.generate(seed);
      S = {
        cfg, speed, seed, round: 0, phase: 'event',
        order: shuffle(REGIONS.map(r => r.id)),
        nations: seats.map(s => {
          const d = NATIONS.find(x => x.id === s.nation);
          return { ...d, human: !!s.human, player: s.player || '', gold: cfg.startGold,
            wh: { wood: 0, rubber: 0, gem: 0 }, ext: { wood: 0, rubber: 0, gem: 0 }, proc: { wood: 0, rubber: 0, gem: 0 },
            aggr: 0.85 + Math.random() * 0.35 };
        }),
        provs: MAP.provs.map(d => {
          const prod = { ...gen.prod[d.id] };
          return { id: d.id, name: d.name, region: d.region, x: d.x, y: d.y, prod, port: gen.ports.has(d.id), coastal: d.coastal, desert: d.desert, owner: null,
            cap: Math.max(3, cfg.capBase + sum(Object.values(prod))) };
        }),
        railEdges: gen.rails,
        stocks: {}, rights: [], chair: rnd(seats.length), auction: null,
        log: [], stats: [], rightSeq: 1, reqSeq: 0, offerSeq: 0,
        event: null, fashoda: null, deck: shuffle(COMMON_EVENTS.slice()), specialUsed: [],
        pending: {}, offers: [], lastTransport: [], status: '', result: null, startedAt: Date.now(),
      };
      index();
      return S;
    }
    function load(state) { S = state; index(); }

    /* ---------- 사람 결정 대기 ---------- */
    // validate(v)가 false면 답을 받지 않는다. fallback()은 AI가 대신 정할 때 쓴다.
    function ask(nid, req, fallback, validate) {
      const n = N(nid);
      if (!n.human) return Promise.resolve(fallback());
      return new Promise(res => {
        const id = ++S.reqSeq;
        S.pending[nid] = { id, ...req };
        resolvers[nid] = { id, res, fallback, validate };
        update();
      });
    }
    function resolveAnswer(nid, value) {
      const r = resolvers[nid]; if (!r) return false;
      if (r.validate && !r.validate(value)) return false;
      delete resolvers[nid]; delete S.pending[nid];
      r.res(value); update();
      return true;
    }
    // 자리를 AI로 넘긴다(접속이 끊긴 플레이어 등)
    function setAI(nid, on = true) {
      const n = N(nid); if (!n) return;
      n.human = !on;
      if (on && resolvers[nid]) { const r = resolvers[nid]; delete resolvers[nid]; delete S.pending[nid]; r.res(r.fallback()); }
      log(on ? `${n.name}: AI가 대신 진행` : `${n.name}: 플레이어가 다시 진행`);
      update();
    }
    const humans = () => S.nations.filter(n => n.human);

    /* ---------- 재고 ---------- */
    function st(pid, nid, res) {
      const a = S.stocks[pid] = S.stocks[pid] || {};
      const b = a[nid] = a[nid] || {};
      return b[res] = b[res] || { old: 0, nw: 0 };
    }
    function prodAmount(p, res) {
      if (!p.owner || !(p.prod[res] > 0)) return 0;
      if (ev('malaria') && S.event.targets.includes(p.id)) return 0;
      const dia = ev('diamond') && res === 'gem' && p.region === 'S' ? 1 : 0;
      return p.prod[res] + N(p.owner).ext[res] + dia;
    }
    function projectedProduction() {
      const out = [];
      for (const p of S.provs) for (const res of RES) { const q = prodAmount(p, res); if (q > 0) out.push({ pid: p.id, nid: p.owner, res, qty: q }); }
      return out;
    }
    function stockList(withProjected) {
      const out = [];
      for (const pid in S.stocks) for (const nid in S.stocks[pid]) for (const res of RES) {
        const s = S.stocks[pid][nid][res]; if (!s) continue;
        const q = s.old + s.nw; if (q > 0) out.push({ pid, nid, res, qty: q });
      }
      if (withProjected) for (const pr of projectedProduction()) out.push(pr);
      return out;
    }

    /* ---------- 경로 ---------- */
    function hasRight(grantor, grantee, extra) {
      const list = extra ? S.rights.concat(extra) : S.rights;
      return list.some(r => r.grantor === grantor && r.grantee === grantee && r.until >= S.round);
    }
    function canUse(nid, pid, extra) {
      const o = P[pid].owner;
      if (!o) return S.cfg.unownedPassable;
      if (o === nid) return true;
      if (S.fashoda === nid && P[pid].region === 'L') return true;
      if (ev('suez') && (S.event.free || S.event.access.includes(nid))) return true;
      return hasRight(o, nid, extra);
    }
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
    const anyRailToPort = pid => !!exportPath('__', pid, null, q => revealed(P[q].region));

    /* ---------- 진행 ---------- */
    async function run() {
      for (S.round = 1; S.round <= ROUNDS; S.round++) {
        const t0 = Date.now();
        const reg = S.order[S.round - 1];
        const stat = { round: S.round, region: REG[reg].name, auctions: 0, goldAfter: {}, stuck: {}, discarded: {}, sold: {} };
        S.nations.forEach(n => { stat.stuck[n.id] = 0; stat.discarded[n.id] = 0; stat.sold[n.id] = 0; });
        S.stats.push(stat);
        log(`제${S.round}회담 · ${REG[reg].name} (다음: ${S.order[S.round] ? REG[S.order[S.round]].name : '없음'})`, 'h');
        S.phase = 'event'; S.lastTransport = [];
        log(`지도 공개: ${REG[reg].name}의 철도·항구·산출량`);
        await eventPhase(stat);
        S.phase = 'auction'; update();
        await auctionPhase(stat);
        afterAuctionEvents();
        S.nations.forEach(n => { stat.goldAfter[n.id] = n.gold; });
        S.phase = 'tech'; update(); await techPhase();
        S.phase = 'negotiate'; update(); await negotiatePhase();
        S.phase = 'produce'; produce(); update();
        S.phase = 'transport'; S.lastTransport = transport(stat); update(); await sleep(S.speed);
        S.phase = 'sale'; update(); await salePhase(stat);
        endOfRoundEvents();
        stat.ms = Date.now() - t0;
        S.rights = S.rights.filter(r => r.until > S.round);
        S.offers = [];
        S.event = null;
        update();
      }
      S.round = ROUNDS; S.phase = 'end';
      const rank = S.nations.slice().sort((a, b) => b.gold - a.gold);
      const top = rank[0].gold, winners = rank.filter(n => n.gold === top);
      S.result = { rank: rank.map(n => ({ id: n.id, gold: n.gold })), winners: winners.map(n => n.id) };
      log(`게임 종료 — ${winners.map(n => n.name).join(', ')} ${winners.length > 1 ? '공동 ' : ''}승리 (${top}골드)`, 'h');
      update();
    }

    /* ---------- 경매 ---------- */
    async function auctionPhase(stat) {
      const reg = curRegion();
      while (true) {
        const pool = S.provs.filter(p => p.region === reg && !p.owner);
        if (!pool.length) break;
        const chair = S.nations[S.chair];
        const rev = pool[rnd(pool.length)];
        S.auction = { rev: rev.id, bundle: [rev.id], high: null, bid: 0, chair: chair.id, cands: [], turn: null, active: [] };
        S.status = `의장 ${chair.name}이(가) ${rev.name}을(를) 공개`;
        log(`의장 ${chair.name}: ${rev.name} 공개`);
        update(); await sleep(S.speed);
        const cands = ADJ[rev.id].filter(q => P[q].region === reg && !P[q].owner);
        let add = null;
        if (cands.length) {
          S.auction.cands = cands; update();
          add = await ask(chair.id, { type: 'bundle', rev: rev.id, cands }, () => aiBundle(chair, rev, cands), v => v === null || cands.includes(v));
          S.auction.cands = [];
        }
        if (add) { S.auction.bundle.push(add); log(`  ${P[add].name}을(를) 묶어 함께 경매`); }
        update();
        await bidding();
        const A = S.auction;
        const winner = A.high ? N(A.high) : chair;
        const names = A.bundle.map(q => P[q].name).join('+');
        if (A.high) { winner.gold -= A.bid; log(`  ${winner.name} 낙찰: ${names} (${A.bid}골드)`); }
        else log(`  입찰 없음 → 의장 ${chair.name}이(가) 무료로 획득: ${names}`);
        A.bundle.forEach(q => { P[q].owner = winner.id; });
        stat.auctions++;
        S.auction = null; S.chair = (S.chair + 1) % S.nations.length;
        update(); await sleep(S.speed);
      }
    }
    async function bidding() {
      const A = S.auction, n = S.nations.length;
      const active = new Set(S.nations.map(x => x.id).filter(x => !(A.exclude || []).includes(x)));
      let i = (S.chair + 1) % n;
      while (true) {
        if (active.size === 0) break;
        if (active.size === 1 && A.high && active.has(A.high)) break;
        const p = S.nations[i % n]; i++;
        if (!active.has(p.id) || p.id === A.high) continue;
        A.turn = p.id; A.active = [...active];
        S.status = `${p.name} 입찰 차례`;
        update();
        const min = A.bid + S.cfg.minRaise;
        const d = await ask(p.id, { type: 'bid', min }, () => aiBid(p),
          v => v === null || (Number.isInteger(v) && v >= A.bid + S.cfg.minRaise && v <= avail(p)));
        if (d === null) { active.delete(p.id); log(`  ${p.name} 포기`); }
        else { A.bid = d; A.high = p.id; log(`  ${p.name} ${d}골드`); }
        A.turn = null; update();
        if (!p.human) await sleep(S.speed * 0.7);
      }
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
    async function techPhase() {
      for (const n of S.nations) if (!n.human) aiTech(n);
      S.status = '기술 업그레이드';
      update();
      await Promise.all(humans().map(n => ask(n.id, { type: 'tech' }, () => { aiTech(n); return true; })));
    }

    /* ---------- 협상 ---------- */
    async function negotiatePhase() {
      S.status = 'AI 국가들이 이용권을 협상하는 중';
      update();
      if (ev('suez') && !S.event.free && S.event.owner) {
        for (const o of S.nations) if (!o.human && !S.event.access.includes(o.id) && avail(o) >= 5) {
          const { freed } = blockedEntries(o, null, q => !!P[q].owner);
          if (freed >= 6) buySuez(o);
        }
      }
      for (const o of shuffle(S.nations.filter(n => !n.human))) {
        const plan = aiPassagePlan(o);
        if (!plan) continue;
        const order = plan.subset.slice().sort((a, b) => (N(b).human ? 1 : 0) - (N(a).human ? 1 : 0));
        for (const gid of order) {
          const g = N(gid);
          if (hasRight(gid, o.id)) continue;
          const share = plan.value / plan.subset.length;
          let offer = Math.max(1, Math.round(share * 0.3));
          const maxPay = Math.max(1, Math.floor(share * 0.65));
          let ok = false;
          if (g.human) {
            for (let attempt = 0; attempt < 2 && !ok; attempt++) {
              if (avail(o) < offer) break;
              ok = await ask(gid, { type: 'passage', from: o.id, offer, value: r1(plan.value), others: plan.subset.filter(x => x !== gid), retry: attempt > 0 },
                () => { const a = aiAsk(g, o, share); return a !== null && offer >= a; }, v => typeof v === 'boolean');
              if (!ok) {
                log(`  ${g.name}이(가) ${o.name}의 이용권 요청(${offer}골드)을 거절`, 'bad');
                const nxt = Math.round(offer * 1.6 + 1);
                if (nxt > maxPay) break;
                offer = nxt;
              }
            }
          } else {
            const a = aiAsk(g, o, share);
            if (a === null) log(`  ${g.name}이(가) ${o.name}의 이용 요청을 거절`, 'bad');
            else { if (a > offer && a <= maxPay) offer = a; ok = offer >= a && avail(o) >= offer; if (!ok) log(`  ${o.name}–${g.name} 이용권 협상 결렬 (요구 ${a})`, 'bad'); }
          }
          if (ok && avail(o) >= offer) {
            o.gold -= offer; g.gold += offer;
            S.rights.push({ id: S.rightSeq++, grantor: gid, grantee: o.id, scope: 'all', until: S.round });
            log(`  계약: ${g.name} → ${o.name} 항구·철도 이용권 (이번 회담) ${offer}골드`);
          }
          update(); await sleep(S.speed * 0.6);
        }
      }
      S.status = '생산·운송 전 협상';
      update();
      await Promise.all(humans().map(n => ask(n.id, { type: 'negotiate' }, () => true)));
    }

    /* ---------- 생산·운송 ---------- */
    function produce() {
      let total = 0;
      for (const pr of projectedProduction()) { st(pr.pid, pr.nid, pr.res).nw += pr.qty; total += pr.qty; }
      log(`자원 생산: 총 ${total}개`);
    }
    function transport(stat) {
      const rows = {};
      const row = (pid, nid) => rows[pid + '|' + nid] = rows[pid + '|' + nid] || { pid, nid, shipped: { wood: 0, rubber: 0, gem: 0 }, stuck: { wood: 0, rubber: 0, gem: 0 }, lost: { wood: 0, rubber: 0, gem: 0 } };
      for (const pid in S.stocks) for (const nid in S.stocks[pid]) {
        const path = exportPath(nid, pid);
        for (const res of RES) {
          const s = S.stocks[pid][nid][res]; if (!s) continue;
          const q = s.old + s.nw; if (!q) continue;
          const rw = row(pid, nid);
          if (path) { N(nid).wh[res] += q; s.old = 0; s.nw = 0; rw.shipped[res] += q; }
        }
      }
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
      return list.sort((a, b) => a.nid.localeCompare(b.nid));
    }

    /* ---------- 판매 ---------- */
    function sell(n, q, stat) {
      let g = 0;
      for (const r of RES) { const k = Math.max(0, Math.min(n.wh[r], Math.floor(q[r] || 0))); g += k * price(n, r); n.wh[r] -= k; }
      n.gold += g; stat.sold[n.id] = g;
      if (g) log(`  ${n.name} 판매 ${g}골드`);
    }
    async function salePhase(stat) {
      for (const n of S.nations) if (!n.human) sell(n, n.wh, stat);
      S.status = '판매';
      update();
      await Promise.all(humans().map(n => ask(n.id, { type: 'sale' }, () => ({ ...n.wh }),
        v => v && RES.every(r => Number.isInteger(v[r]) && v[r] >= 0 && v[r] <= n.wh[r])).then(q => sell(n, q, stat))));
      S.nations.forEach(n => { n.gold += S.cfg.income; });
      log(`기본 수입 ${S.cfg.income}골드 지급`);
    }

    /* ---------- 이벤트 ---------- */
    const uniqueBy = (f, dir) => {
      const vals = S.nations.map(f), best = dir > 0 ? Math.max(...vals) : Math.min(...vals);
      const who = S.nations.filter((n, i) => vals[i] === best);
      return who.length === 1 ? who[0] : null;
    };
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
    async function eventPhase(stat) {
      const reg = curRegion();
      S.status = `${REG[reg].name} 지도 공개 · 이벤트 추첨`;
      update(); await sleep(S.speed);
      while (true) {
        const pool = S.deck.filter(c => S.round > 1 || !NOT_FIRST_ROUND.includes(c));
        if (SPECIAL_EVENTS[reg] && !S.specialUsed.includes(reg)) pool.push(SPECIAL_EVENTS[reg]);
        if (!pool.length) { S.event = null; log('이벤트 카드가 남지 않음'); break; }
        const forcedList = io.forceEvents || [];
        const forced = forcedList.find(c => pool.includes(c));
        const card = forced || pool[rnd(pool.length)];
        if (forced) forcedList.splice(forcedList.indexOf(forced), 1);
        if (Object.values(SPECIAL_EVENTS).includes(card)) S.specialUsed.push(reg); else S.deck.splice(S.deck.indexOf(card), 1);
        const data = EVENT_SETUP[card]();
        if (!data) { log(`  이벤트 '${EVENT_INFO[card][0]}' 대상 조건 불충족 → 버리고 다시 뽑음`); continue; }
        S.event = { id: card, round: S.round, ...data };
        stat.event = EVENT_INFO[card][0];
        log(`이벤트: ${EVENT_INFO[card][0]}`);
        break;
      }
      update(); await sleep(S.speed * 2);
      if (ev('bankrupt')) await bankruptSale();
      if (ev('cession')) await cessionPick();
      update();
    }
    function buySuez(n) {
      const e = S.event; if (!ev('suez') || e.free || !e.owner || e.access.includes(n.id) || avail(n) < 5) return false;
      n.gold -= 5; N(e.owner).gold += 5; e.access.push(n.id);
      log(`  수에즈: ${n.name} → ${nm(e.owner)} 5골드, 이번 회담 모든 철도·항구 이용`);
      return true;
    }
    async function bankruptSale() {
      const seller = N(S.event.seller);
      const cands = S.provs.filter(p => p.owner === seller.id && baseOut(p) > 0).map(p => p.id);
      S.status = `식민회사 부도: ${seller.name}이(가) 팔 프로빈스를 고르는 중`;
      const pid = await ask(seller.id, { type: 'bankrupt', cands },
        () => cands.slice().sort((a, b) => provValue(seller, [a]) - provValue(seller, [b]))[0], v => cands.includes(v));
      S.auction = { rev: pid, bundle: [pid], high: null, bid: 0, chair: seller.id, cands: [], exclude: [seller.id], special: 'bankrupt', turn: null, active: [] };
      log(`  식민회사 부도: ${seller.name}이(가) ${P[pid].name} 매각`);
      update();
      await bidding();
      const A = S.auction;
      if (A.high) { N(A.high).gold -= A.bid; seller.gold += A.bid; P[pid].owner = A.high; log(`  ${nm(A.high)} 낙찰 ${A.bid}골드 → ${seller.name} 수령`); }
      else log(`  입찰 없음 → 매각 무산, ${seller.name}이(가) 계속 보유`);
      S.auction = null; update();
    }
    async function cessionPick() {
      const few = N(S.event.few), most = N(S.event.most);
      const cands = S.provs.filter(p => p.owner === most.id).map(p => p.id);
      S.status = `식민지 양도: ${few.name}이(가) 고르는 중`;
      const pid = await ask(few.id, { type: 'cession', most: most.id, cands }, () => {
        let best = null;
        for (const id of cands) {
          const c = cessionCost(P[id]); if (c > avail(few)) continue;
          const gain = provValue(few, [id]) - c;
          if (gain > 0 && (!best || gain > best.gain)) best = { id, gain };
        }
        return best ? best.id : null;
      }, v => v === null || (cands.includes(v) && cessionCost(P[v]) <= avail(few)));
      if (!pid) { log(`  식민지 양도: ${few.name}이(가) 양도받지 않음`); return; }
      const c = cessionCost(P[pid]);
      few.gold -= c; most.gold += c; P[pid].owner = few.id;
      log(`  식민지 양도: ${P[pid].name} ${most.name} → ${few.name} (산출 ${baseOut(P[pid])}개×${P[pid].port ? 6 : 3} = ${c}골드)`);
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

    /* ---------- AI ---------- */
    function provValue(n, bundle) {
      const rem = ROUNDS - S.round + 1;
      const inB = q => bundle.includes(q);
      let v = 0;
      for (const pid of bundle) {
        const p = P[pid];
        const per = sum(RES.map(r => p.prod[r] > 0 ? (p.prod[r] + n.ext[r]) * price(n, r) : 0));
        const ship = exportPath(n.id, pid, null, inB) ? 1 : anyRailToPort(pid) ? 0.5 : 0.15;
        v += per * rem * ship * 0.6;
        if (isPort(pid)) v += 1.3 * rem;
        if (RAIL[pid].length >= 3) v += 0.4 * rem;
      }
      for (const p of S.provs) {
        if (p.owner !== n.id || inB(p.id)) continue;
        const per = sum(RES.map(r => prodAmount(p, r) * price(n, r)));
        if (!per) continue;
        if (!exportPath(n.id, p.id) && exportPath(n.id, p.id, null, inB)) v += per * rem * 0.35;
      }
      return v;
    }
    const goldLeader = () => S.nations.slice().sort((a, b) => b.gold - a.gold)[0];
    function aiBundle(chair, rev, cands) {
      const opener = cands.find(c => isPort(c) !== isPort(rev.id) && railNb(rev.id).includes(c));
      if (opener && Math.random() < 0.7) return opener;
      if (Math.random() < 0.35) return cands.slice().sort((a, b) => provValue(chair, [b]) - provValue(chair, [a]))[0];
      return null;
    }
    function aiBid(n) {
      const A = S.auction;
      const reg = curRegion();
      const val = provValue(n, A.bundle) * n.aggr;
      const left = S.provs.filter(p => p.region === reg && !p.owner && !A.bundle.includes(p.id)).length;
      const reserve = Math.min(avail(n) * 0.35, left * 2);
      const cap = Math.min(val, avail(n) - reserve);
      const next = A.bid + S.cfg.minRaise + (Math.random() < 0.25 ? 1 : 0);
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
    function blockedEntries(n, extraRights, okExtra) {
      const list = stockList(phaseBefore('produce')).filter(s => s.nid === n.id);
      let blocked = 0, freed = 0;
      const cache = {};
      for (const s of list) {
        if (!(s.pid in cache)) cache[s.pid] = !!exportPath(n.id, s.pid);
        if (cache[s.pid]) continue;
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

    /* ---------- 거래 ---------- */
    // side: {gold, res:{wood,rubber,gem}, all:bool}  all = 그 나라의 모든 항구·철도 이용권
    const cleanSide = sd => ({ gold: Math.max(0, Math.floor(+sd.gold || 0)), res: Object.fromEntries(RES.map(r => [r, Math.max(0, Math.floor(+(sd.res && sd.res[r]) || 0))])), all: !!sd.all });
    const sideEmpty = sd => !sd.gold && !sum(Object.values(sd.res)) && !sd.all;
    const untilOf = dur => dur === 9 ? ROUNDS : S.round + Math.max(0, Math.min(1, dur | 0));
    function rightsValue(n, rights) {
      if (!rights.length) return 0;
      const { freed } = blockedEntries(n, rights);
      const extra = Math.max(0, Math.min(rights[0].until, ROUNDS) - S.round);
      let future = 0;
      if (extra) for (const p of S.provs) if (p.owner === n.id && !exportPath(n.id, p.id) && exportPath(n.id, p.id, rights)) future += sum(RES.map(r => prodAmount(p, r) * price(n, r)));
      return (phaseBefore('transport') ? freed : 0) + future * extra * 0.6;
    }
    function evalForAI(ai, from, give, get, until) {
      const rIn = give.all ? [{ grantor: from.id, grantee: ai.id, scope: 'all', until }] : [];
      const rOut = get.all ? [{ grantor: ai.id, grantee: from.id, scope: 'all', until }] : [];
      const recv = give.gold + sum(RES.map(r => give.res[r] * price(ai, r) * 0.9)) + rightsValue(ai, rIn);
      const helpThem = rightsValue(from, rOut);
      const cost = get.gold + sum(RES.map(r => get.res[r] * price(ai, r))) + (rOut.length ? 1 + 0.35 * helpThem : 0);
      const lead = goldLeader().id === from.id;
      const margin = 0.5 + (lead ? 1.5 : 0) + cost * 0.05;
      return { recv, give: cost, margin, ok: recv - cost >= margin, lead };
    }
    function tradeCheck(a, b, give, get) {
      if (sideEmpty(give) && sideEmpty(get)) return '주고받을 것을 고르세요.';
      if (give.gold > avail(a) || get.gold > avail(b)) return '가용 골드가 부족합니다 (최고 입찰액은 묶여 있습니다).';
      if (RES.some(r => give.res[r] > a.wh[r] || get.res[r] > b.wh[r])) return '창고 자원이 부족합니다.';
      if ((give.all && !provCount(a)) || (get.all && !provCount(b))) return '영토가 없어 이용권을 줄 수 없습니다.';
      return null;
    }
    function describe(sd, owner) {
      const a = [];
      if (sd.gold) a.push(`${sd.gold}골드`);
      RES.forEach(r => sd.res[r] && a.push(`${RK[r]} ${sd.res[r]}`));
      if (sd.all) a.push(`${owner.name} 항구·철도 이용권`);
      return a.join(', ') || '없음';
    }
    function execTrade(a, b, give, get, until) {
      a.gold -= give.gold; b.gold += give.gold; b.gold -= get.gold; a.gold += get.gold;
      RES.forEach(r => { a.wh[r] -= give.res[r]; b.wh[r] += give.res[r]; b.wh[r] -= get.res[r]; a.wh[r] += get.res[r]; });
      if (give.all) S.rights.push({ id: S.rightSeq++, grantor: a.id, grantee: b.id, scope: 'all', until });
      if (get.all) S.rights.push({ id: S.rightSeq++, grantor: b.id, grantee: a.id, scope: 'all', until });
      log(`  거래 성립: ${a.name} ↔ ${b.name} (${a.name} 줌: ${describe(give, a)} / ${b.name} 줌: ${describe(get, b)}${give.all || get.all ? `, 이용권 ~${until}회담` : ''})`);
    }

    /* ---------- 아무 때나 하는 행동 ---------- */
    function act(nid, a) {
      if (!S || !a) return { ok: false, msg: '잘못된 요청' };
      const me = N(nid);
      if (!me) return { ok: false, msg: '참가자가 아닙니다' };
      switch (a.type) {
        case 'answer': {
          const p = S.pending[nid];
          if (!p || p.id !== a.id) return { ok: false, msg: '이미 처리된 요청입니다' };
          return resolveAnswer(nid, a.value) ? { ok: true } : { ok: false, msg: '받을 수 없는 값입니다' };
        }
        case 'buyTech': {
          if (!S.pending[nid] || S.pending[nid].type !== 'tech') return { ok: false, msg: '기술 단계가 아닙니다' };
          const ok = buyTech(me, a.kind, a.res); update();
          return ok ? { ok: true } : { ok: false, msg: '골드가 부족하거나 최대 단계입니다' };
        }
        case 'suez': { const ok = buySuez(me); update(); return ok ? { ok: true } : { ok: false, msg: '수에즈 권리를 살 수 없습니다' }; }
        case 'trade': {
          if (S.phase === 'end') return { ok: false, msg: '게임이 끝났습니다' };
          const to = N(a.to); if (!to || to === me) return { ok: false, msg: '상대를 고르세요' };
          const give = cleanSide(a.give || {}), get = cleanSide(a.get || {});
          const err = tradeCheck(me, to, give, get); if (err) return { ok: false, msg: err };
          const until = untilOf(a.dur);
          if (to.human) {
            const offer = { id: ++S.offerSeq, from: me.id, to: to.id, give, get, until, round: S.round };
            S.offers.push(offer);
            log(`  ${me.name} → ${to.name} 거래 제안`);
            update();
            return { ok: true, msg: `${to.name}에게 제안을 보냈습니다. 상대가 수락하면 바로 거래됩니다.`, offer: offer.id };
          }
          const e = evalForAI(to, me, give, get, until);
          const detail = `${to.name} 평가 — 받는 가치 ${r1(e.recv)} · 주는 가치 ${r1(e.give)} · 요구 이익 ${r1(e.margin)}${e.lead ? ' (선두 견제)' : ''}`;
          if (!e.ok) { log(`  ${to.name}이(가) ${me.name}의 거래 제안을 거절`, 'bad'); update(); return { ok: false, msg: `${to.name}이(가) 거절했습니다.`, detail }; }
          execTrade(me, to, give, get, until); update();
          return { ok: true, msg: `${to.name}이(가) 수락했습니다.`, detail };
        }
        case 'offerReply': {
          const i = S.offers.findIndex(o => o.id === a.id && o.to === nid);
          if (i < 0) return { ok: false, msg: '이미 처리된 제안입니다' };
          const o = S.offers[i]; S.offers.splice(i, 1);
          const from = N(o.from);
          if (!a.accept) { log(`  ${me.name}이(가) ${from.name}의 거래 제안을 거절`, 'bad'); update(); return { ok: true }; }
          const err = tradeCheck(from, me, o.give, o.get);
          if (err) { log(`  ${from.name}–${me.name} 거래 무산: ${err}`, 'bad'); update(); return { ok: false, msg: err }; }
          execTrade(from, me, o.give, o.get, o.until); update();
          return { ok: true };
        }
        case 'offerCancel': {
          const i = S.offers.findIndex(o => o.id === a.id && o.from === nid);
          if (i >= 0) { S.offers.splice(i, 1); update(); }
          return { ok: true };
        }
      }
      return { ok: false, msg: '알 수 없는 행동' };
    }

    return {
      newGame, load, run, act, setAI,
      get state() { return S; },
      // 화면에서 쓰는 계산
      N, nm, ev, curRegion, revealed, isPort, railBlocked, railNb, price, phaseBefore, avail, baseOut, cessionCost, provCount,
      prodAmount, exportPath, blockedRoute, blockedEntries, provValue, techCost, stockList, rail: id => RAIL[id], P: () => P,
    };
  }

  return { createEngine, RES, RK, NATIONS, REGIONS, REG, DEFAULT_CFG, ROUNDS, PH_ORDER, EVENT_INFO, ADJ };
})();
if (typeof module !== 'undefined') module.exports = AfricaEngine;
