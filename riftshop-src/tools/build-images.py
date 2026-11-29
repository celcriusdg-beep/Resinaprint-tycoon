#!/usr/bin/env python3
"""Match Magic cards to Scryfall's clean, sharp scans (run after build-tcg.py).

    python3 tools/build-images.py        # writes src/data/scryfall.json  { cardId: "<scryfall id without dashes>" }

Matched by TCGplayer product id (Scryfall stores it), else by set + collector number, else Scryfall's /cards/tcgplayer/{id}.
One Piece keeps TCGplayer's photos: every public One Piece picture (Bandai's site, Limitless, TCGplayer) carries Bandai's
"SAMPLE" stamp, and TCGplayer's always show the right alternate art.
"""
import json, os, sys, time, urllib.parse, urllib.request

DATA = os.path.join(os.path.dirname(__file__), '..', 'src', 'data')
UA = {'User-Agent': 'rift-trader-data/1.0', 'Accept': 'application/json'}


def fetch(url, binary=False):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                b = r.read()
                return b if binary else b.decode('utf-8', 'replace')
        except Exception as e:  # noqa: BLE001
            if getattr(e, 'code', 0) == 404:
                return None
            print('  retry', url, e, file=sys.stderr)
            time.sleep(2 + 3 * i)
    raise SystemExit(f'failed: {url}')


# ── Magic ──
def magic():
    mtg = json.load(open(os.path.join(DATA, 'mtg.json')))
    by_tcg, by_num = {}, {}
    for sid in [s for s in mtg['sets'] if not s.endswith('-C')]:
        url = 'https://api.scryfall.com/cards/search?' + urllib.parse.urlencode({'q': f'e:{sid.lower()} unique:prints include:extras', 'order': 'set'})
        got = 0
        while url:
            d = json.loads(fetch(url))
            for c in d['data']:
                sfid = c['id'].replace('-', '')
                for k in ('tcgplayer_id', 'tcgplayer_etched_id'):
                    if c.get(k):
                        by_tcg[c[k]] = sfid
                by_num[(sid, c['collector_number'])] = sfid
                got += 1
            url = d.get('next_page') if d.get('has_more') else None
            time.sleep(0.12)
        print('MTG', sid, got, 'scryfall prints', file=sys.stderr)
    out, miss = {}, []
    for c in mtg['cards']:
        sf = by_tcg.get(c[8]) or by_num.get((c[3], c[2])) or by_num.get((c[3], c[2].lstrip('0')))
        if sf:
            out[c[0]] = sf
        else:
            miss.append(c)
    # Cards from bonus sheets etc. live under other Scryfall set codes: ask by TCGplayer id.
    for c in miss:
        d = fetch(f'https://api.scryfall.com/cards/tcgplayer/{c[8]}')
        if d:
            out[c[0]] = json.loads(d)['id'].replace('-', '')
        time.sleep(0.12)
    print('MTG matched', len(out), '/', len(mtg['cards']), file=sys.stderr)
    return out


if __name__ == '__main__':
    path = os.path.join(DATA, 'scryfall.json')
    json.dump(magic(), open(path, 'w'), separators=(',', ':'))
    print('wrote', path, os.path.getsize(path) // 1024, 'KB', file=sys.stderr)
