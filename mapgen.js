// 매판 달라지는 지도: 항구·철도·산출량을 규칙 안에서 무작위로 만든다.
// 지형(칸 위치, 이름, 구획, 해안·사막 여부)은 map-data.js 그대로 쓰고, 그 위에 아래 규칙을 지킨다.
//
// 항구   해안 칸(47곳) 중에서 28~32곳. 구획마다 2곳 이상, 섬(마다가스카르)마다 1곳 이상,
//        사막 항구 2곳 이상, 서로 붙은 항구 쌍은 20쌍 이하(지금 기본 지도 18쌍 수준).
// 철도   모든 칸에 철도가 1개 이상(고립된 칸 없음). 철도로 이어진 덩어리마다 항구가 하나 이상
//        (영구히 고립된 칸 없음). 철도 구간 104~116개, 칸당 연결 최대 4개(4개짜리는 4칸 이하),
//        3개짜리 갈림길 10~22칸, 본토 노선망은 3덩어리 이하.
// 산출량 사막은 0. 나머지는 자원 1종(85%) 또는 2종, 자원별 1개(82%)·2개(16%)·3개(2%).
//        자원 종류는 구획의 기본 성격(기본 지도 산출 비율)을 따른다. 자원별 총량은 기본 지도의
//        ±20%, 구획별 총량은 ±35% 안. 남아프리카 보석 산지 2곳 이상, 구획마다 생산 칸 절반 이상이 1개 초과 금지(과밀 방지).
const MapGen = (() => {
  const RESS = ['wood', 'rubber', 'gem'];
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const provs = MAP.provs, byId = Object.fromEntries(provs.map(p => [p.id, p]));
  const ADJ0 = Object.fromEntries(provs.map(p => [p.id, []]));
  MAP.edges.forEach(([a, b]) => { ADJ0[a].push(b); ADJ0[b].push(a); });
  // 육지 덩어리(본토와 섬)
  const landOf = {}; let landN = 0;
  for (const p of provs) {
    if (p.id in landOf) continue;
    const st = [p.id]; landOf[p.id] = landN;
    while (st.length) { const x = st.pop(); for (const y of ADJ0[x]) if (!(y in landOf)) { landOf[y] = landN; st.push(y); } }
    landN++;
  }
  const landSize = {}; provs.forEach(p => landSize[landOf[p.id]] = (landSize[landOf[p.id]] || 0) + 1);
  const mainland = +Object.keys(landSize).sort((a, b) => landSize[b] - landSize[a])[0];
  const coastal = provs.filter(p => p.coastal);
  const regions = [...new Set(provs.map(p => p.region))];

  // 기본 지도의 구획별 자원 성격과 총량
  const base = { total: { wood: 0, rubber: 0, gem: 0 }, reg: {} };
  regions.forEach(r => base.reg[r] = { wood: 0.6, rubber: 0.6, gem: 0.6, sum: 0 });
  provs.forEach(p => RESS.forEach(r => { const q = p.prod[r] || 0; base.total[r] += q; base.reg[p.region][r] += q; base.reg[p.region].sum += q; }));

  const pick = (R, arr) => arr[Math.floor(R() * arr.length)];
  const shuffle = (R, a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function genPorts(R) {
    for (let t = 0; t < 2000; t++) {
      const n = 28 + Math.floor(R() * 5);
      const set = new Set();
      // 섬마다 1곳, 구획마다 3곳을 먼저 채운 뒤 나머지는 해안 전체에서
      for (let l = 0; l < landN; l++) if (l !== mainland) { const c = coastal.filter(p => landOf[p.id] === l); if (c.length) set.add(pick(R, c).id); }
      for (const r of regions) { const c = shuffle(R, coastal.filter(p => p.region === r && landOf[p.id] === mainland)); c.slice(0, 2).forEach(p => set.add(p.id)); }
      const rest = shuffle(R, coastal.filter(p => !set.has(p.id)));
      while (set.size < n && rest.length) set.add(rest.pop().id);
      const desert = [...set].filter(id => byId[id].desert).length;
      let adjPairs = 0; for (const id of set) for (const nb of ADJ0[id]) if (set.has(nb) && id < nb) adjPairs++;
      if (desert >= 2 && adjPairs <= 20) return set;
    }
    throw new Error('항구 생성 실패');
  }

  function genRails(R, ports) {
    for (let t = 0; t < 400; t++) {
      const deg = Object.fromEntries(provs.map(p => [p.id, 0]));
      const rails = new Set(), key = (a, b) => a < b ? a + '|' + b : b + '|' + a;
      const add = (a, b) => { rails.add(key(a, b)); deg[a]++; deg[b]++; };
      // 1) 몇몇 항구에서 노선을 뻗어 모든 칸을 덮는다 (끝을 한 칸씩 늘림, 칸당 2개까지)
      const portList = [...ports];
      const seeds = new Set(shuffle(R, portList).slice(0, 10));
      for (let l = 0; l < landN; l++) if (l !== mainland && ![...seeds].some(id => landOf[id] === l)) { const c = portList.filter(id => landOf[id] === l); if (c.length) seeds.add(c[0]); }
      const assigned = new Set(seeds); let tips = [...seeds];
      while (assigned.size < provs.length) {
        const cand = [];
        for (const tp of tips) if (deg[tp] < 2) for (const u of ADJ0[tp]) if (!assigned.has(u)) cand.push([tp, u]);
        if (cand.length) {
          const [tp, u] = pick(R, cand); add(tp, u); assigned.add(u); tips.push(u);
          if (deg[tp] >= 2) tips = tips.filter(x => x !== tp);
          continue;
        }
        const orphan = provs.filter(p => !assigned.has(p.id) && ADJ0[p.id].some(n => assigned.has(n)));
        if (orphan.length) {
          const u = pick(R, orphan).id;
          const tp = ADJ0[u].filter(n => assigned.has(n)).sort((a, b) => deg[a] - deg[b])[0];
          add(tp, u); assigned.add(u); tips.push(u); continue;
        }
        const free = portList.filter(id => !assigned.has(id));
        if (!free.length) break;
        const s = pick(R, free); assigned.add(s); tips.push(s);
      }
      if (assigned.size < provs.length) continue;
      // 2) 목표 구간 수까지 갈림길을 더한다. 떨어진 노선끼리 잇는 구간을 우선
      const target = 104 + Math.floor(R() * 13);
      const comp = () => { const c = {}; let k = 0; const g = {}; provs.forEach(p => g[p.id] = []); rails.forEach(s => { const [a, b] = s.split('|'); g[a].push(b); g[b].push(a); }); for (const p of provs) { if (p.id in c) continue; const st = [p.id]; c[p.id] = k; while (st.length) { const x = st.pop(); for (const y of g[x]) if (!(y in c)) { c[y] = k; st.push(y); } } k++; } return c; };
      let guard = 0;
      while (rails.size < target && guard++ < 2000) {
        const c = comp();
        const four = provs.filter(p => deg[p.id] >= 4).length;
        const cand = [];
        for (const [a, b] of MAP.edges) {
          if (rails.has(key(a, b))) continue;
          const cap = x => deg[x] < 3 || (deg[x] === 3 && four < 4 && R() < 0.15);
          if (!cap(a) || !cap(b)) continue;
          cand.push([a, b, c[a] !== c[b] ? 6 : 1]);
        }
        if (!cand.length) break;
        let tot = cand.reduce((s, x) => s + x[2], 0), r = R() * tot;
        for (const [a, b, w] of cand) { r -= w; if (r <= 0) { add(a, b); break; } }
      }
      // 3) 규칙 검사
      const c = comp();
      const compPorts = {}; ports.forEach(id => compPorts[c[id]] = true);
      if (provs.some(p => !compPorts[c[p.id]] || deg[p.id] === 0)) continue;
      const mainComps = new Set(provs.filter(p => landOf[p.id] === mainland).map(p => c[p.id])).size;
      const d3 = provs.filter(p => deg[p.id] === 3).length, d4 = provs.filter(p => deg[p.id] >= 4).length;
      if (rails.size < 104 || rails.size > 116 || d4 > 4 || d3 < 10 || d3 > 22 || mainComps > 3) continue;
      return [...rails].map(s => s.split('|'));
    }
    throw new Error('철도 생성 실패');
  }

  function genProd(R) {
    for (let t = 0; t < 3000; t++) {
      const prod = {}, tot = { wood: 0, rubber: 0, gem: 0 }, regTot = {};
      regions.forEach(r => regTot[r] = 0);
      for (const p of provs) {
        prod[p.id] = {};
        if (p.desert) continue;
        const w = base.reg[p.region];
        const kinds = R() < 0.85 ? 1 : 2;
        const pool = RESS.slice();
        for (let k = 0; k < kinds; k++) {
          const s = pool.reduce((a, r) => a + w[r], 0); let x = R() * s, res = pool[0];
          for (const r of pool) { x -= w[r]; if (x <= 0) { res = r; break; } }
          pool.splice(pool.indexOf(res), 1);
          const u = R(), q = u < 0.82 ? 1 : u < 0.98 ? 2 : 3;
          prod[p.id][res] = q; tot[res] += q; regTot[p.region] += q;
        }
      }
      const ok = RESS.every(r => Math.abs(tot[r] - base.total[r]) <= base.total[r] * 0.2)
        && regions.every(r => Math.abs(regTot[r] - base.reg[r].sum) <= Math.max(3, base.reg[r].sum * 0.35))
        && provs.filter(p => p.region === 'S' && prod[p.id].gem > 0).length >= 2;
      if (ok) return prod;
    }
    throw new Error('산출량 생성 실패');
  }

  function generate(seed) {
    const R = rng(seed);
    const ports = genPorts(R);
    const rails = genRails(R, ports);
    const prod = genProd(R);
    return { seed, ports, rails, prod };
  }
  return { generate, landOf, mainland };
})();
if (typeof module !== 'undefined') module.exports = MapGen;
