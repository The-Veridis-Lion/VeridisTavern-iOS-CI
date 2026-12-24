"""One synthetic iPhone X round. Pipe g3-ink-reader VIDEO into this script with [row] JSON.

No image, tile data or glyph template is returned. inkResult.code: 0 complete,
1 too few video frames, 2 nonmonotone time, 3 missing calibration, 4 ambiguous
templates, 5 incomplete transitions, 6 missing input records. No imputation.
points: [length, lastAbsent-due, firstPresent-due, lastAbsent-editEnd,
firstPresent-editEnd, nativeGap, videoGap, firstPresent-rAF1, firstPresent-rAF2].
Clocks are the captured native timestamp bar, not display hardware timestamps.
"""
import json
import sys
from operator import sub
from pathlib import Path
from statistics import median


def distance(a, b):
    return sum(map(abs, map(sub, a, b)))


def template(samples):
    return [int(median(values)) for values in zip(*samples)]


def tiles(row, grid):
    x, y, cols, rows = grid
    # WebKit's viewport may exclude the iOS safe areas. Include all possible
    # vertical offsets between the CSS viewport and the screen clock.
    boxes = row.get('inkBoxes', [])
    if not boxes:
        return range(cols * rows)
    left = min(l*375/w for _, w, h, l, t, bw, bh in boxes)
    right = max((l+bw)*375/w for _, w, h, l, t, bw, bh in boxes)
    top = min(t*375/w for _, w, h, l, t, bw, bh in boxes)
    bottom = max((t+bh)*375/w + max(0, 812-h*375/w) for _, w, h, l, t, bw, bh in boxes)
    return [j*cols+i for j in range(rows) for i in range(cols)
            if left <= x+4*i+2 <= right and top-4 <= y+4*j+2 <= bottom+4]


def transitions(result, classified, keys, start):
    # Keep the old rejections and original frame edges alongside any wider
    # measurement. Edge rows: size, t0-due, t1-due, PTS0, PTS1, n0, n1.
    counts = dict(noAbsent=0, noPresent=0, neither=0, outOfOrder=0, ptsTie=0,
                  tooEarly=0, sameStamp=0, wider=0, noEarlier=0, noLater=0)
    result.update(rawMissing=[], rawEdges=[], widerEdges=[], reasons=counts)
    for size, when, before, after, one, two in keys:
        due = start + when
        prev = next((f for f in reversed(classified) if f[2] < size), None)
        curr = next((f for f in classified if f[2] >= size), None)
        if not prev or not curr:
            counts['neither' if not prev and not curr else 'noAbsent' if not prev else 'noPresent'] += 1
            result['rawMissing'].append(size)
            continue
        t0, p0, n0 = prev
        t1, p1, n1 = curr
        result['rawEdges'].append([size, t0-due, t1-due, p0, p1, n0, n1])
        if t0 >= t1 or p0 >= p1 or t1 < before-40:
            result['rawMissing'].append(size)
            if t0 > t1 or p0 > p1:
                counts['outOfOrder'] += 1
                continue
            if p0 == p1:
                counts['ptsTie'] += 1
                continue
            if t1 < before-40:
                counts['tooEarly'] += 1
                continue
            # PTS advanced, but the native bar did not. Only use confirmed
            # states strictly outside BOTH original time and PTS endpoints.
            counts['sameStamp'] += 1
            left = next((f for f in reversed(classified)
                         if f[0] < t0 and f[1] < p0 and f[2] < size), None)
            right = next((f for f in classified
                          if f[0] > t1 and f[1] > p1 and f[2] >= size), None)
            if not left or not right:
                counts['noEarlier'] += int(not left)
                counts['noLater'] += int(not right)
                continue
            t0, p0, n0 = left
            t1, p1, n1 = right
            result['widerEdges'].append([size, t0-due, t1-due, p0, p1, n0, n1])
            counts['wider'] += 1
        result['points'].append([size, t0-due, t1-due, t0-after, t1-after,
                                 t1-t0, round(p1-p0, 1), t1-one, t1-two])
    result['code'] = 0 if len(result['points']) == 36 else 5
    return result


def analyze(row, stream):
    result = dict(code=6, points=[])
    keys = sorted(row.get('ink', []))
    cal = sorted(row.get('inkCal', []))
    if ([v[0] for v in keys] != list(range(1, 37)) or
            [v[0] for v in cal] != list(range(37))):
        for _ in stream:  # Let the reader exit normally even on missing metadata.
            pass
        return result
    start, end = row['wall'], row['endWall']
    period = 1 << 20
    samples, grid = [], None
    for line in stream:
        pts, word, x, y, cols, rows, data = json.loads(line)
        if word < 0:
            continue
        stamp = word + period * round((start-word)/period)
        if stamp < start-300 or stamp > cal[-1][2]:
            continue
        if not grid:
            grid = (x, y, cols, rows)
        if grid != (x, y, cols, rows) or len(data) != cols*rows:
            raise ValueError('grid')
        samples.append((stamp, pts, bytes(data)))
    timed = [s for s in samples if s[0] <= end]
    result.update(code=1, frames=len(timed))
    if len(timed) < 3:
        return result
    result.update(stampBack=sum(b[0] < a[0] for a, b in zip(samples, samples[1:])),
                  ptsBack=sum(b[1] < a[1] for a, b in zip(samples, samples[1:])),
                  stampRepeats=sum(b[0] == a[0] for a, b in zip(timed, timed[1:])),
                  ptsRepeats=sum(b[1] == a[1] for a, b in zip(timed, timed[1:])))
    if result['stampBack'] or result['ptsBack']:
        return dict(result, code=2)
    offsets = [t-p for t, p, _ in timed]
    shift = median(offsets)
    result.update(maxGap=max(b[0]-a[0] for a, b in zip(timed, timed[1:])),
                  jitter=round(max(abs(x-shift) for x in offsets), 1))
    # Calibrate every prefix. A wrap may move the whole textarea upward.
    # Do not assume any fixed font size, whitespace appearance or row capacity.
    groups = [[v for t, _, v in samples if a+max(50, (b-a)*.35) <= t < b-5]
              for _, a, b in cal]
    result['calCounts'] = list(map(len, groups))
    if not all(groups):
        return dict(result, code=3)
    idx = tiles(row, grid)
    patterns = [template([[v[i] for i in idx] for v in group[-7:]]) for group in groups]
    # Use the strongest local changes for each successive prefix. Pixels that
    # never change, as well as unrelated motion outside the editor, have no vote.
    active = set()
    for a, b in zip(patterns, patterns[1:]):
        changes = sorted(((abs(v-u), i) for i, (u, v) in enumerate(zip(a, b))), reverse=True)
        active.update(i for delta, i in changes[:24] if delta >= 18)
    selected = sorted(active)
    patterns = [bytes(v[i] for i in selected) for v in patterns]
    locations = [idx[i] for i in selected]
    separation = [[distance(a, b) for b in patterns] for a in patterns]
    result.update(cells=len(selected), separation=min(v for i, ds in enumerate(separation)
                                                     for j, v in enumerate(ds) if i != j))
    if result['separation'] < 80:
        return dict(result, code=4)
    classified = []
    for stamp, pts, data in timed:
        vector = bytes(data[i] for i in locations)
        (d, n), (other, m) = sorted((distance(vector, p), i) for i, p in enumerate(patterns))[:2]
        # Ambiguous frames widen the measured interval instead of becoming
        # evidence for one of the adjacent lengths.
        if 4*(other-d) >= separation[n][m]:
            classified.append((stamp, pts, n))
    result['classified'] = len(classified)
    result['seenCounts'] = [sum(n == i for _, _, n in classified) for i in range(37)]
    return transitions(result, classified, keys, start)


if __name__ == '__main__':
    data = json.loads(Path(sys.argv[1]).read_bytes())
    [row] = data
    row['inkResult'] = analyze(row, sys.stdin)
    print(json.dumps(data, separators=(',', ':')))
