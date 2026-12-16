"""아프리카 실루엣 이미지에서 육각 프로빈스 지도 데이터(map-data.js)를 만든다.

사용법: python3 tools/make_map.py <실루엣.png> <출력 map-data.js>
필요: numpy, pillow, opencv-python-headless
"""
import sys, json, math
from collections import Counter
import numpy as np
import cv2
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
R = 32.0            # 육각형 반지름(이미지 픽셀)
COVER = 0.42        # 육지 비율이 이 이상이면 프로빈스

# 위경도 → 이미지 좌표 (원본 900x994 실루엣 기준으로 맞춘 선형 변환)
def ll(lat, lon):
    return 80 + (lon + 17) * 10.3, 124 + (37 - lat) * 10.7

W_, R_, G_ = 'wood', 'rubber', 'gem'
# 이름, 위도, 경도, 구획, 생산, 항구, 사막
PLACES = [
  # 북아프리카
  ('탕헤르', 35.8, -5.8, 'N', {W_: 1}, 1, 0), ('라바트', 34.0, -6.8, 'N', {W_: 1}, 1, 0),
  ('모가도르', 31.5, -9.8, 'N', {}, 1, 0), ('마라케시', 31.6, -7.5, 'N', {W_: 1}, 0, 0),
  ('중부 아틀라스', 33.2, -4.0, 'N', {W_: 2}, 0, 0), ('오랑', 35.7, -0.6, 'N', {W_: 1}, 1, 0),
  ('알제', 36.7, 3.0, 'N', {W_: 1}, 1, 0), ('콩스탕틴', 36.3, 6.6, 'N', {W_: 1}, 0, 0),
  ('튀니스', 36.8, 10.2, 'N', {G_: 1}, 1, 0), ('스팍스', 34.7, 10.7, 'N', {}, 1, 0),
  ('트리폴리', 32.9, 13.2, 'N', {}, 1, 0), ('시르트', 31.0, 17.0, 'N', {}, 1, 1),
  ('키레나이카', 32.2, 21.0, 'N', {W_: 1}, 1, 0), ('타필랄트', 31.0, -4.0, 'N', {}, 0, 1),
  ('투아트', 27.0, 0.0, 'N', {}, 0, 1), ('아하가르', 23.0, 5.5, 'N', {G_: 1}, 0, 1),
  ('가다메스', 30.0, 9.5, 'N', {}, 0, 1), ('페잔', 26.0, 14.0, 'N', {G_: 1}, 0, 1),
  ('티베스티', 21.0, 18.0, 'N', {}, 0, 1), ('사하라 서부', 25.5, -13.5, 'N', {}, 1, 1),
  ('타우데니', 22.5, -4.0, 'N', {}, 0, 1), ('그랑에르그', 29.5, 3.0, 'N', {}, 0, 1),
  ('리비아 사막', 27.0, 20.0, 'N', {}, 0, 1), ('엘골레아', 30.5, 6.0, 'N', {}, 0, 1),
  ('티네르트', 26.5, 9.0, 'N', {}, 0, 1), ('이질리', 25.5, -8.0, 'N', {}, 0, 1),
  # 나일 분지
  ('알렉산드리아', 31.2, 29.9, 'L', {}, 1, 0), ('카이로', 30.0, 31.2, 'L', {W_: 1}, 0, 0),
  ('시와', 29.0, 25.5, 'L', {}, 0, 1), ('수에즈', 29.9, 32.6, 'L', {}, 1, 0),
  ('룩소르', 25.7, 32.6, 'L', {W_: 1}, 0, 0), ('아스완', 24.0, 32.9, 'L', {G_: 1}, 0, 0),
  ('홍해 연안', 23.0, 35.0, 'L', {}, 1, 1), ('누비아', 20.5, 30.5, 'L', {}, 0, 1),
  ('하르툼', 15.6, 32.5, 'L', {W_: 1, R_: 1}, 0, 0), ('코르도판', 13.0, 30.0, 'L', {W_: 1}, 0, 0),
  ('다르푸르', 13.0, 25.0, 'L', {G_: 1}, 0, 0), ('수아킨', 19.1, 37.3, 'L', {}, 1, 0),
  ('수드', 8.0, 31.0, 'L', {R_: 1}, 0, 0), ('바르엘가잘', 8.0, 27.0, 'L', {R_: 1}, 0, 0),
  ('쿠프라', 24.0, 23.0, 'L', {}, 0, 1), ('동부 사막', 27.5, 31.5, 'L', {}, 0, 1),
  ('카살라', 15.5, 36.0, 'L', {W_: 1}, 0, 0), ('엔네디', 17.0, 23.0, 'L', {}, 0, 1),
  ('블루나일', 11.5, 34.0, 'L', {W_: 1}, 0, 0), ('셀리마', 21.5, 27.0, 'L', {}, 0, 1),
  # 서아프리카
  ('누악쇼트', 18.0, -15.9, 'W', {}, 1, 1), ('아드라르', 20.5, -11.0, 'W', {}, 0, 1),
  ('생루이', 16.0, -16.3, 'W', {W_: 1}, 1, 0), ('다카르', 14.7, -17.3, 'W', {W_: 1}, 1, 0),
  ('감비아', 13.4, -15.5, 'W', {W_: 1}, 1, 0), ('푸타잘롱', 11.0, -12.0, 'W', {W_: 1, G_: 1}, 0, 0),
  ('프리타운', 8.5, -13.2, 'W', {W_: 1}, 1, 0), ('몬로비아', 6.3, -10.8, 'W', {R_: 1}, 1, 0),
  ('상아 해안', 5.5, -5.0, 'W', {W_: 2}, 1, 0), ('황금 해안', 5.3, -1.0, 'W', {G_: 1, W_: 1}, 1, 0),
  ('아샨티', 7.0, -1.6, 'W', {G_: 1}, 0, 0), ('다호메이', 6.5, 2.3, 'W', {W_: 1}, 1, 0),
  ('라고스', 6.5, 3.4, 'W', {R_: 1}, 1, 0), ('니제르 삼각주', 4.8, 6.5, 'W', {R_: 2}, 1, 0),
  ('바마코', 12.6, -8.0, 'W', {W_: 1}, 0, 0), ('팀북투', 16.8, -3.0, 'W', {}, 0, 1),
  ('모시', 12.4, -1.5, 'W', {W_: 1}, 0, 0), ('니아메', 13.5, 2.1, 'W', {W_: 1}, 0, 0),
  ('아가데스', 17.0, 8.0, 'W', {}, 0, 1), ('카노', 12.0, 8.5, 'W', {W_: 1}, 0, 0),
  ('소코토', 13.0, 5.2, 'W', {W_: 1}, 0, 0), ('베누에', 8.0, 9.0, 'W', {W_: 1, R_: 1}, 0, 0),
  ('왈라타', 17.0, -7.0, 'W', {}, 0, 1), ('카이스', 14.4, -11.4, 'W', {W_: 1}, 0, 0),
  ('콩', 9.0, -4.5, 'W', {W_: 1}, 0, 0), ('일로린', 8.5, 4.5, 'W', {W_: 1}, 0, 0),
  ('가오', 16.3, 0.0, 'W', {}, 0, 1), ('기니 고원', 8.5, -9.5, 'W', {G_: 1}, 0, 0),
  # 적도 아프리카
  ('차드 호수', 13.0, 14.0, 'Q', {W_: 1}, 0, 0), ('와다이', 13.0, 20.5, 'Q', {W_: 1}, 0, 0),
  ('보르쿠', 18.0, 19.0, 'Q', {}, 0, 1), ('두알라', 4.0, 9.7, 'Q', {R_: 2}, 1, 0),
  ('아다마와', 7.0, 13.0, 'Q', {W_: 1}, 0, 0), ('우방기', 4.5, 18.5, 'Q', {R_: 2}, 0, 0),
  ('리브르빌', 0.4, 9.4, 'Q', {W_: 1, R_: 1}, 1, 0), ('오고웨', -1.0, 11.5, 'Q', {W_: 2}, 0, 0),
  ('콩고 하구', -6.0, 12.5, 'Q', {R_: 1}, 1, 0), ('레오폴드빌', -4.3, 15.3, 'Q', {R_: 2}, 0, 0),
  ('콩고 분지', 0.0, 20.0, 'Q', {R_: 3}, 0, 0), ('상가', 2.0, 16.0, 'Q', {R_: 1, W_: 1}, 0, 0),
  ('이투리', 2.0, 28.0, 'Q', {R_: 2}, 0, 0), ('카사이', -5.0, 21.0, 'Q', {R_: 1, G_: 1}, 0, 0),
  ('카탕가', -10.0, 26.0, 'Q', {G_: 2}, 0, 0), ('마니에마', -3.0, 26.0, 'Q', {R_: 1}, 0, 0),
  ('바기르미', 10.5, 16.5, 'Q', {W_: 1}, 0, 0), ('우엘레', 4.0, 24.0, 'Q', {R_: 2}, 0, 0),
  ('적도 삼림', 0.5, 24.5, 'Q', {W_: 2}, 0, 0), ('콰일루', -6.0, 18.0, 'Q', {R_: 1}, 0, 0),
  ('로마미', -7.5, 24.0, 'Q', {G_: 1}, 0, 0), ('살라마트', 10.0, 20.0, 'Q', {W_: 1}, 0, 0),
  # 동아프리카
  ('마사와', 15.6, 39.4, 'E', {}, 1, 0), ('아비시니아 고원', 9.0, 38.7, 'E', {W_: 1, G_: 1}, 0, 0),
  ('곤다르', 12.6, 37.5, 'E', {W_: 1}, 0, 0), ('하라르', 9.3, 42.0, 'E', {W_: 1}, 0, 0),
  ('지부티', 11.6, 43.1, 'E', {}, 1, 0), ('오가덴', 7.0, 45.0, 'E', {}, 0, 1),
  ('베르베라', 10.4, 45.0, 'E', {}, 1, 1), ('과르다푸이', 10.5, 49.5, 'E', {}, 1, 1),
  ('모가디슈', 2.0, 45.3, 'E', {}, 1, 0), ('주바', 1.0, 42.0, 'E', {W_: 1}, 0, 0),
  ('우간다', 1.5, 32.5, 'E', {R_: 1, W_: 1}, 0, 0), ('케냐 고원', -0.5, 36.8, 'E', {W_: 2}, 0, 0),
  ('몸바사', -4.0, 39.6, 'E', {W_: 1}, 1, 0), ('대호수', -1.5, 31.5, 'E', {R_: 1}, 0, 0),
  ('탕가니카', -6.0, 31.5, 'E', {G_: 1, R_: 1}, 0, 0), ('잔지바르', -6.2, 39.2, 'E', {R_: 1}, 1, 0),
  ('도도마', -6.0, 35.7, 'E', {W_: 1}, 0, 0), ('린디', -10.0, 39.7, 'E', {W_: 1}, 1, 0),
  ('르완다', -2.0, 29.8, 'E', {W_: 1}, 0, 0), ('오비아', 5.5, 48.5, 'E', {}, 1, 1),
  ('투르카나', 3.5, 36.0, 'E', {}, 0, 1), ('시다모', 5.5, 39.0, 'E', {W_: 1}, 0, 0),
  ('라무', -2.3, 40.9, 'E', {}, 1, 0), ('송게아', -10.5, 35.5, 'E', {W_: 1}, 0, 0),
  ('디에고수아레스', -12.3, 49.3, 'E', {W_: 1}, 1, 0), ('타마타브', -18.1, 49.4, 'E', {R_: 1}, 1, 0),
  ('타나나리브', -18.9, 47.5, 'E', {W_: 1, G_: 1}, 0, 0), ('툴레아르', -23.4, 43.7, 'E', {}, 1, 0),
  ('마중가', -15.7, 46.3, 'E', {W_: 1}, 1, 0), ('포르도팽', -25.0, 47.0, 'E', {}, 1, 0),
  # 남아프리카
  ('루안다', -8.8, 13.2, 'S', {W_: 1}, 1, 0), ('벵겔라', -12.6, 13.4, 'S', {W_: 1}, 1, 0),
  ('비에 고원', -12.4, 17.0, 'S', {W_: 1}, 0, 0), ('바로체', -15.5, 23.0, 'S', {W_: 1}, 0, 0),
  ('잠베지', -15.0, 30.0, 'S', {W_: 1, G_: 1}, 0, 0), ('니아살란드', -13.0, 34.0, 'S', {W_: 1, R_: 1}, 0, 0),
  ('모잠비크', -15.0, 40.7, 'S', {W_: 1}, 1, 0), ('소팔라', -19.8, 34.9, 'S', {W_: 1}, 1, 0),
  ('마쇼날란드', -18.0, 31.0, 'S', {G_: 1}, 0, 0), ('마타벨레', -20.0, 28.5, 'S', {G_: 1}, 0, 0),
  ('베추아날란드', -22.0, 24.0, 'S', {}, 0, 1), ('칼라하리', -24.5, 20.0, 'S', {}, 0, 1),
  ('다마랄란드', -21.0, 16.5, 'S', {}, 0, 1), ('월비스만', -23.0, 14.5, 'S', {}, 1, 1),
  ('뤼데리츠', -26.6, 15.2, 'S', {G_: 1}, 1, 1), ('트란스발', -25.5, 28.5, 'S', {G_: 3}, 0, 0),
  ('로렌수마르케스', -26.0, 32.6, 'S', {W_: 1}, 1, 0), ('오렌지 자유국', -28.8, 26.0, 'S', {G_: 2}, 0, 0),
  ('나탈', -29.8, 31.0, 'S', {W_: 1}, 1, 0), ('바수톨란드', -29.5, 28.0, 'S', {W_: 1}, 0, 0),
  ('케이프', -33.9, 18.4, 'S', {W_: 1}, 1, 0), ('포트엘리자베스', -34.0, 25.6, 'S', {W_: 1}, 1, 0),
  ('카루', -32.0, 22.0, 'S', {}, 0, 1), ('트란스케이', -32.0, 28.5, 'S', {W_: 1}, 1, 0),
  ('오밤보', -17.5, 16.0, 'S', {W_: 1}, 0, 0), ('카탄가 남부', -12.5, 27.5, 'S', {G_: 1}, 0, 0),
  ('테테', -16.0, 33.5, 'S', {W_: 1}, 0, 0), ('나마콸란드', -29.5, 18.0, 'S', {}, 1, 1),
  ('카프리비', -17.8, 23.5, 'S', {}, 0, 0), ('그리콸란드', -28.7, 23.5, 'S', {G_: 1}, 0, 0),
]

im = np.array(Image.open(SRC).convert('L'))
mask = (im < 60).astype(np.uint8)
mask[960:, :] = 0                      # 워터마크 제거
H, Wd = mask.shape

# 해안선 경로
cs, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
cs = [c for c in cs if cv2.contourArea(c) > 1500]
outline = ''
for c in cs:
    a = cv2.approxPolyDP(c, 1.2, True)[:, 0, :]
    outline += 'M' + 'L'.join(f'{x},{y}' for x, y in a) + 'Z'

# 뾰족한 꼭짓점(pointy-top) 육각 격자
dx, dy = math.sqrt(3) * R, 1.5 * R
cells = {}
for row in range(int(H / dy) + 2):
    for col in range(int(Wd / dx) + 2):
        cx = col * dx + (dx / 2 if row % 2 else 0)
        cy = row * dy
        # 육각형 안 표본점으로 육지 비율 계산
        tot = land = 0
        for sx in np.linspace(-R * 0.85, R * 0.85, 9):
            for sy in np.linspace(-R * 0.85, R * 0.85, 9):
                # 육각형 내부 판정 (pointy-top)
                ax, ay = abs(sx), abs(sy)
                if ax > dx / 2 or ay > R - ax / math.sqrt(3):
                    continue
                px, py = int(cx + sx), int(cy + sy)
                tot += 1
                if 0 <= px < Wd and 0 <= py < H and mask[py, px]:
                    land += 1
        if tot and land / tot >= COVER:
            cells[(col, row)] = (cx, cy)

def nbrs(col, row):
    if row % 2:
        d = [(1, 0), (-1, 0), (0, -1), (1, -1), (0, 1), (1, 1)]
    else:
        d = [(1, 0), (-1, 0), (-1, -1), (0, -1), (-1, 1), (0, 1)]
    return [(col + a, row + b) for a, b in d]

keys = sorted(cells, key=lambda k: (k[1], k[0]))
idx = {k: i for i, k in enumerate(keys)}

# 지명 배정: 총 거리 최소 매칭(헝가리안). 항구 지명은 해안 칸에, 내륙 지명은 내륙 칸에 붙도록 가중
from scipy.optimize import linear_sum_assignment
def is_coastal(k):
    return any(n not in cells for n in nbrs(*k))
pts = [(ll(p[1], p[2]), p) for p in PLACES]
cost = np.zeros((len(keys), len(pts)))
for i, k in enumerate(keys):
    cx, cy = cells[k]
    co = is_coastal(k)
    for j, ((x, y), p) in enumerate(pts):
        d = math.hypot(cx - x, cy - y)
        if p[5] and not co:
            d += R * 1.2
        bonus = (R * 1.6) ** 2 if (p[5] or (p[4] and not p[6])) else 0
        cost[i, j] = d * d - bonus
ri, ci = linear_sum_assignment(cost)
assign = {keys[i]: pts[j][1] for i, j in zip(ri, ci)}
used = {assign[k][0] for k in assign}
# 잘 알려진 해안 지명이 격자에서 밀려난 곳은 이름을 바꿔 준다 (해당 지명의 생산·항구 정보 사용)
OVERRIDE = {'기니 고원': '프리타운', '콩': '상아 해안', '아샨티': '황금 해안', '일로린': '라고스',
            '베누에': '니제르 삼각주', '감비아': '다카르', '카이스': '생루이', '오고웨': '리브르빌',
            '하라르': '지부티', '곤다르': '마사와', '도도마': '잔지바르', '콩스탕틴': '알제', '스팍스': '튀니스'}
BYNAME = {p[0]: p for p in PLACES}
for k in keys:
    if assign[k][0] in OVERRIDE:
        assign[k] = BYNAME[OVERRIDE[assign[k][0]]]

provs = []
for k in keys:
    cx, cy = cells[k]
    name, _, _, reg, prod, port, desert = assign[k]
    coastal = any(n not in cells for n in nbrs(*k))
    provs.append({'id': 'p%d' % idx[k], 'name': name, 'region': reg, 'x': round(cx, 1), 'y': round(cy, 1),
                  'prod': prod, 'port': bool(port and coastal), 'desert': bool(desert), 'coastal': coastal})

# 철도: 모든 칸이 철도로 항구에 닿되, 칸마다 철도 연결은 1~2개만 둔다.
# 몇몇 항구에서 노선을 출발시켜 끝을 한 칸씩 늘려 가며 모든 칸을 덮는다(경로 덮개).
# 더 붙일 곳이 없는 칸만 예외로 기존 노선 중간에 잇는다(그 칸이 갈림길, 연결 3개).
import random
ports_k = [k for k in keys if provs[idx[k]]['port']]
land = set(keys)
def nb_land(k):
    return [n for n in nbrs(*k) if n in land]

def build(rng):
    seeds = rng.sample(ports_k, 11)
    deg = {k: 0 for k in keys}
    assigned = set(seeds)
    rails = set()
    tips = list(seeds)                 # 늘릴 수 있는 노선 끝
    junctions = 0
    while len(assigned) < len(keys):
        cand = [(t, u) for t in tips if deg[t] < 2 for u in nb_land(t) if u not in assigned]
        if cand:
            # 사막보다 생산 칸, 그리고 무작위
            t, u = rng.choice(cand)
            rails.add(tuple(sorted((idx[t], idx[u])))); deg[t] += 1; deg[u] += 1
            assigned.add(u); tips.append(u)
            if deg[t] >= 2: tips.remove(t)
            continue
        free_ports = [k for k in ports_k if k not in assigned]
        orphan = [u for u in keys if u not in assigned and any(n in assigned for n in nb_land(u))]
        if orphan:
            u = rng.choice(orphan)
            t = min((n for n in nb_land(u) if n in assigned), key=lambda n: deg[n])
            if deg[t] >= 2: junctions += 1
            rails.add(tuple(sorted((idx[t], idx[u])))); deg[t] += 1; deg[u] += 1
            assigned.add(u); tips.append(u)
        elif free_ports:
            p = rng.choice(free_ports); assigned.add(p); tips.append(p)
        else:
            break
    return rails, deg, junctions

def comps(rails):
    g = {i: [] for i in range(len(keys))}
    for a, b in rails: g[a].append(b); g[b].append(a)
    seen, out = set(), []
    for i in g:
        if i in seen: continue
        st, c = [i], []
        seen.add(i)
        while st:
            x = st.pop(); c.append(x)
            for y in g[x]:
                if y not in seen: seen.add(y); st.append(y)
        out.append(c)
    return out

best = None
for trial in range(400):
    rng = random.Random(trial)
    rails, deg, junc = build(rng)
    cs = comps(rails)
    # 모든 덩어리에 항구가 있어야 한다
    if any(not any(provs[i]['port'] for i in c) for c in cs):
        continue
    sizes = sorted(len(c) for c in cs)
    # 갈림길은 적게, 노선 길이는 고르게(너무 짧은 노선 감점)
    score = junc * 3 + sum(1 for x in sizes if x < 4) * 2 + np.std(sizes) * 0.3
    if best is None or score < best[0]:
        best = (score, trial, rails, deg, junc, sizes)
score, trial, railset, deg, junc, sizes = best
print('rail seed', trial, 'junctions', junc, 'lines', len(sizes), sizes)
print('degree histogram', Counter(deg.values()) if False else sorted(Counter(deg.values()).items()))

edges = []
for k in keys:
    for n in nbrs(*k):
        if n in cells and idx[n] > idx[k]:
            edges.append([provs[idx[k]]['id'], provs[idx[n]]['id'], 1 if (idx[k], idx[n]) in railset else 0])
print('rails', len(railset), 'of', len(edges))

# 수동 조정: 노선 추가, 항구 줄이기 (철도망을 만든 뒤 적용해 기존 노선은 그대로 둔다)
MANUAL_RAILS = [('가다메스', '엘골레아'), ('아드라르', '타우데니'), ('타우데니', '왈라타'),
                ('아가데스', '차드 호수'), ('셀리마', '시와'), ('코르도판', '블루나일'), ('블루나일', '수드'),
                ('리브르빌', '상가'), ('콩고 분지', '우엘레'), ('시다모', '케냐 고원'), ('콰일루', '카사이'),
                ('카사이', '탕가니카'), ('송게아', '잠베지')]
# 사막 항구는 그 칸의 유일한 쓸모라 지우지 않는다. 생산 칸 가운데 이웃 항구와 겹치는 곳만 뺀다.
PORTS_REMOVE = ['모가도르', '생루이', '프리타운', '오랑', '상아 해안', '키레나이카', '린디',
                '포트엘리자베스', '트란스케이']
pid = {p['name']: p['id'] for p in provs}
for a, b in MANUAL_RAILS:
    hit = [e for e in edges if {e[0], e[1]} == {pid[a], pid[b]}]
    assert hit, (a, b, '이웃이 아님')
    hit[0][2] = 1
for p in provs:
    if p['name'] in PORTS_REMOVE:
        p['port'] = False
# 모든 철도 덩어리에 항구가 남았는지 확인
g = {p['id']: [] for p in provs}
for a, b, r in edges:
    if r: g[a].append(b); g[b].append(a)
byid = {p['id']: p for p in provs}
seen = set()
for p in provs:
    if p['id'] in seen: continue
    st, c = [p['id']], []
    seen.add(p['id'])
    while st:
        x = st.pop(); c.append(x)
        for y in g[x]:
            if y not in seen: seen.add(y); st.append(y)
    ports_ = [byid[x]['name'] for x in c if byid[x]['port']]
    assert ports_, ('항구 없는 노선', [byid[x]['name'] for x in c])
    print('line', len(c), ports_)

from collections import Counter
print('provinces', len(provs), Counter(p['region'] for p in provs))
print('ports', Counter(p['region'] for p in provs if p['port']))
print('unnamed', [p['name'] for p in provs if p['name'].endswith('인근')])
print('unused', [p[0] for p in PLACES if p[0] not in used])

minx = min(p['x'] for p in provs) - R - 6; maxx = max(p['x'] for p in provs) + R + 6
miny = min(p['y'] for p in provs) - R - 6; maxy = max(p['y'] for p in provs) + R + 6
data = {'R': R, 'view': [round(minx), round(miny), round(maxx - minx), round(maxy - miny)],
        'outline': outline, 'provs': provs, 'edges': edges}
with open(OUT, 'w', encoding='utf8') as f:
    f.write('// tools/make_map.py 로 생성한 지도 데이터\nconst MAP = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\nif (typeof module !== \'undefined\') module.exports = MAP;\n')
