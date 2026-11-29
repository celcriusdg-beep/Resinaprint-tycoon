#!/usr/bin/env python3
"""Build One Piece and Magic card data for Rift Trader from TCGCSV (daily dumps of TCGplayer's catalog and prices).

    python3 tools/build-tcg.py            # writes src/data/op.json and src/data/mtg.json

Needs network access to tcgcsv.com. Each file:
    { "game", "date", "sets": { id: {name, date, pack, box, case, msrpPack, msrpBox, perBox, perCase, tcg:{pack,box,case}, base?, collector?} },
      "cards": [[id, name, number, set, rarity, kind, price, foil|0, tcgProductId, type], ...] }
kind: std (regular), alt (alternate/borderless/extended art, parallels), over (manga, SP, gold, treasure, special foils, serialized), sig (signed).
Prices are TCGplayer market prices in USD.
"""
import json, re, sys, time, urllib.request, os
from datetime import date

BASE = 'https://tcgcsv.com/tcgplayer'
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'data')
TODAY = date.today().isoformat()
UA = {'User-Agent': 'rift-trader-data/1.0'}


def get(path):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(f'{BASE}/{path}', headers=UA), timeout=60) as r:
                return json.load(r)['results']
        except Exception as e:  # noqa: BLE001
            print('  retry', path, e, file=sys.stderr)
            time.sleep(2 + i * 3)
    raise SystemExit(f'failed: {path}')


def ext(p, key):
    for e in p.get('extendedData', []):
        if e['name'] == key:
            return e['value']
    return None


def prices_by_id(cat, gid):
    out = {}
    for x in get(f'{cat}/{gid}/prices'):
        v = x.get('marketPrice') or x.get('midPrice') or x.get('lowPrice')
        if v:
            out.setdefault(x['productId'], {})[x['subTypeName']] = round(v, 2)
    return out


def tags(name):
    return [t for t in re.findall(r'\(([^)]*)\)', name)]


def clean(name):
    return re.sub(r'\s*\([^)]*\)', '', name).strip()


def sane(sp, per_box, per_case):
    """Fix outliers: a case is about its boxes, a pack about a box share (bad listings happen)."""
    if 'box' in sp:
        want_case = sp['box'] * per_case
        if 'case' not in sp or not (0.6 * want_case <= sp['case'] <= 1.6 * want_case):
            sp['case'] = round(want_case, 2)
        want_pack = sp['box'] / per_box
        if 'pack' not in sp or not (0.6 * want_pack <= sp['pack'] <= 2.5 * want_pack):
            sp['pack'] = round(want_pack * 1.15, 2)
    return sp


def sealed(products, prices, patterns):
    """Find pack/box/case products by name pattern; returns (prices, ids)."""
    got, ids = {}, {}
    for kind, pat in patterns.items():
        for p in products:
            if re.search(pat, p['name']) and not re.search(r'Sleeved|Japanese|Minimal|Sample|Omega|Art Bundle|Master Case|Bundle', p['name']):
                pr = prices.get(p['productId'], {})
                v = pr.get('Normal') or pr.get('Foil')
                if v:
                    got[kind], ids[kind] = v, p['productId']
                    break
    return got, ids


# ── One Piece ───────────────────────────────────────────────────────────

def one_piece():
    groups = get('68/groups')
    keep = []
    for g in groups:
        a = (g['abbreviation'] or '').strip()
        if g['publishedOn'][:10] > TODAY:
            continue
        m = re.match(r'^(OP\d\d)(-EB\d\d)?$', a) or re.match(r'^(EB\d\d)$', a)
        if m:
            keep.append((m.group(1), g))
    keep.sort(key=lambda x: x[1]['publishedOn'])
    sets, cards = {}, []
    for sid, g in keep:
        print('OP', sid, g['name'], file=sys.stderr)
        products = get(f"68/{g['groupId']}/products")
        prices = prices_by_id(68, g['groupId'])
        sp, ids = sealed(products, prices, {'case': r'Booster Box Case$', 'box': r'Booster Box$', 'pack': r'Booster Pack$'})
        if 'box' not in sp:
            print('  no box price, skipping', file=sys.stderr)
            continue
        sane(sp, 24, 12)
        n = 0
        for p in products:
            r = ext(p, 'Rarity')
            num = ext(p, 'Number')
            if not r or not num or r in ('DON!!',) or 'DON' in p['name']:
                continue
            t = ' '.join(tags(p['name']))
            if re.search(r'Manga|\bSP\b|Gold|Treasure|Super|Serial|Red Super|Full Art', t):
                kind = 'over'
            elif re.search(r'Alternate Art|Parallel|Jolly|Wanted', t):
                kind = 'alt'
            else:
                kind = 'std'
            pr = prices.get(p['productId'], {})
            price = max(pr.values()) if pr else 0
            if not price:
                continue
            cards.append([f"{sid.lower()}-{p['productId']}", clean(p['name']), num, sid, r, kind, price, 0, p['productId'], ext(p, 'CardType') or ''])
            n += 1
        sets[sid] = {'name': g['name'].replace('Extra Booster: ', ''), 'date': g['publishedOn'][:10], **sp,
                     'msrpPack': 3.99, 'msrpBox': 95.76, 'perBox': 24, 'perCase': 12,
                     'tcg': {'pack': ids.get('pack', 0), 'box': ids.get('box', 0), 'case': ids.get('case', 0)}}
        print('  ', n, 'cards', sp, file=sys.stderr)
    return {'game': 'op', 'date': TODAY, 'sets': sets, 'cards': cards}


# ── Magic: The Gathering (Play Booster era) ─────────────────────────────

MTG_SETS = ['MKM', 'OTJ', 'MH3', 'BLB', 'DSK', 'FDN', 'DFT', 'TDM', 'FIN', 'EOE', 'SPM', 'TLA', 'ECL', 'TMT', 'SOS', 'MSH', 'HOB', 'FRA', 'TRK']
SPECIAL_FOIL = r'Surge|Galaxy|Textured|Serialized|Neon|Raised|Gilded|Etched|Rainbow|Halo|Step-and-Compleat|Confetti|Fracture Foil|Ripple|Oil Slick|Mana Foil|Chocobo Track|Fabled|Silver Foil|Gold Foil|First Place|Poster|Double'


def magic():
    groups = {(g['abbreviation'] or '').strip(): g for g in get('1/groups')}
    sets, cards = {}, []
    for sid in MTG_SETS:
        g = groups.get(sid)
        if not g or g['publishedOn'][:10] > TODAY:
            continue
        print('MTG', sid, g['name'], file=sys.stderr)
        products = get(f"1/{g['groupId']}/products")
        prices = prices_by_id(1, g['groupId'])
        sp, ids = sealed(products, prices, {'case': r'Play Booster (Display|Box) Case$', 'box': r'Play Booster (Display|Box)$', 'pack': r'Play Booster Pack$'})
        cp, cids = sealed(products, prices, {'case': r'Collector Booster (Display|Box) Case$', 'box': r'Collector Booster (Display|Box)$', 'pack': r'Collector Booster Pack$'})
        if 'box' not in sp:
            print('  no play booster box, skipping', file=sys.stderr)
            continue
        per = 36 if 'pack' in sp and sp['box'] / sp['pack'] > 33 else 30
        sane(sp, per, 6)
        n = 0
        for p in products:
            r = ext(p, 'Rarity')
            num = ext(p, 'Number')
            if r not in ('C', 'U', 'R', 'M', 'S') or not num:
                continue
            tg = [t for t in tags(p['name']) if not re.fullmatch(r'\d+', t)]
            t = ' '.join(tg)
            if re.search(r'Japanese|Art Card|Token|Oversized|Display Commander|Prerelease|Promo|Bundle|Buy-a-Box', t):
                continue
            kind = 'sig' if 'Signed' in tg else 'over' if re.search(SPECIAL_FOIL + '|Serial', t) else 'alt' if tg else 'std'
            pr = prices.get(p['productId'], {})
            normal, foil = pr.get('Normal'), pr.get('Foil')
            if kind == 'alt' and not normal and (foil or 0) > 500:
                kind = 'over'  # foil-only ultra-rare printing (serialized-style chase card)
            if kind == 'over':
                price = foil or normal
                foil = price
            else:
                price = normal or foil
            if not price:
                continue
            cards.append([f"{sid.lower()}-{p['productId']}", clean(p['name']), num, sid, r, kind, price, foil or 0, p['productId'], ''])
            n += 1
        name = g['name']
        sets[sid] = {'name': name, 'date': g['publishedOn'][:10], **sp, 'perBox': per, 'perCase': 6,
                     'msrpPack': round(min(sp['pack'], 5.99), 2), 'msrpBox': round(min(sp['box'], per * 5.99), 2),
                     'tcg': {'pack': ids.get('pack', 0), 'box': ids.get('box', 0), 'case': ids.get('case', 0)}}
        if 'box' in cp:
            sane(cp, 12, 6)
            sets[f'{sid}-C'] = {'name': f'{name} Collector', 'date': g['publishedOn'][:10], **cp, 'perBox': 12, 'perCase': 6,
                                'msrpPack': round(min(cp['pack'], 29.99), 2), 'msrpBox': round(min(cp['box'], 12 * 29.99), 2),
                                'base': sid, 'collector': True,
                                'tcg': {'pack': cids.get('pack', 0), 'box': cids.get('box', 0), 'case': cids.get('case', 0)}}
        print('  ', n, 'cards', sp, 'collector', cp, file=sys.stderr)
    return {'game': 'mtg', 'date': TODAY, 'sets': sets, 'cards': cards}


if __name__ == '__main__':
    for name, fn in (('op', one_piece), ('mtg', magic)):
        data = fn()
        path = os.path.join(OUT, f'{name}.json')
        with open(path, 'w') as f:
            json.dump(data, f, separators=(',', ':'), ensure_ascii=False)
        print(name, len(data['sets']), 'sets', len(data['cards']), 'cards', os.path.getsize(path) // 1024, 'KB', file=sys.stderr)
