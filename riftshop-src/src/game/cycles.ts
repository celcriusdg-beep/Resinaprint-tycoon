import { GAMES, SET_IDS, SETS, type GameId, type SetId } from '../data/cards';
import { pick, random, weighted } from './rng';
import type { CyclePhase, GameState, MarketCycle } from './types';
import { log, notify } from './sim';

// The market has a life of its own: each game booms and crashes, sets go out of print (and climb) or get reprinted
// (and drop), and your own buying and selling moves prices (market depth, see economy.addFlow).

/** Sets released before this date count as out of print at the start (distributors are out of them). */
export const IN_PRINT_FROM = '2025-06-01';

/** The set whose print run this is (Magic Collector Boosters follow their main set). */
export function baseSet(set: SetId): SetId {
  return SETS[set]?.base ?? set;
}

/** Still being printed and distributed: wholesalers carry it and stores restock it. */
export function inPrint(g: GameState, set: SetId): boolean {
  const b = baseSet(set);
  const date = SETS[b]?.date;
  if (date && date < IN_PRINT_FROM && !(g.reprinted ?? []).includes(b)) return false;
  return !(g.oop ?? []).includes(b);
}

/** Boxes in a sealed product (a pack is a fraction of a box). */
export function boxUnits(set: SetId, kind: 'pack' | 'box' | 'case', qty = 1): number {
  const s = SETS[set];
  return qty * (kind === 'pack' ? 1 / s.perBox : kind === 'case' ? s.perCase : 1);
}

// ── Booms and crashes ──

export const PHASES: Record<CyclePhase, { target: number; label: string; icon: string; days: [number, number] }> = {
  crash: { target: 0.7, label: 'Crash', icon: '📉', days: [4, 8] },
  cool: { target: 0.88, label: 'Cooling', icon: '🌧️', days: [5, 10] },
  normal: { target: 1, label: 'Steady', icon: '➖', days: [5, 12] },
  hot: { target: 1.12, label: 'Heating up', icon: '🔥', days: [5, 10] },
  boom: { target: 1.3, label: 'Boom', icon: '🚀', days: [4, 8] },
};

/** What tends to come next: booms often end in a crash, crashes recover. */
const NEXT: Record<CyclePhase, [CyclePhase, number][]> = {
  normal: [['normal', 35], ['hot', 25], ['cool', 25], ['boom', 7], ['crash', 8]],
  hot: [['boom', 35], ['normal', 35], ['cool', 30]],
  boom: [['crash', 40], ['cool', 35], ['normal', 25]],
  cool: [['crash', 25], ['normal', 50], ['hot', 25]],
  crash: [['cool', 40], ['normal', 40], ['hot', 20]],
};

const between = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));

function phaseNews(game: GameId, phase: CyclePhase): { title: string; text: string } {
  const n = GAMES.find((x) => x.id === game)!.name;
  switch (phase) {
    case 'boom': return { title: `${n} is booming`, text: `Everyone wants ${n} right now — singles and sealed are climbing fast. Booms don't last: good time to sell.` };
    case 'hot': return { title: `${n} is heating up`, text: `More people are buying ${n}. Prices are drifting up.` };
    case 'cool': return { title: `${n} is cooling off`, text: `Interest in ${n} is fading a bit. Prices are slipping.` };
    case 'crash': return { title: `${n} market crash`, text: `${n} prices are crashing — panic sellers everywhere. Painful if you're holding, a chance if you have cash.` };
    default: return { title: `${n} is steady`, text: `The ${n} market has calmed down.` };
  }
}

function stepCycle(g: GameState, game: GameId): void {
  g.cycle = g.cycle ?? {};
  let c: MarketCycle | undefined = g.cycle[game];
  if (!c) c = g.cycle[game] = { phase: 'normal', mult: 1, until: g.day + between(...PHASES.normal.days) };
  if (g.day >= c.until) {
    const next = weighted(NEXT[c.phase]);
    const changed = next !== c.phase;
    c.phase = next;
    c.until = g.day + between(...PHASES[next].days);
    if (changed && next !== 'normal') {
      const news = phaseNews(game, next);
      notify(g, PHASES[next].icon, news.title, news.text);
      log(g, next === 'crash' || next === 'cool' ? 'bad' : 'info', `${PHASES[next].icon} ${news.title}.`);
    }
  }
  // Prices move towards the phase's level over a few days.
  c.mult = Math.round((c.mult + (PHASES[c.phase].target - c.mult) * 0.3) * 1000) / 1000;
}

// ── Print runs ──

function goOutOfPrint(g: GameState): void {
  const game = pick(GAMES).id;
  // The oldest set of that game that is still in print.
  const list = SET_IDS.filter((s) => SETS[s].game === game && !SETS[s].collector && inPrint(g, s));
  if (list.length < 3) return;
  const set = list.sort((a, b) => (SETS[a].date ?? a).localeCompare(SETS[b].date ?? b))[0];
  g.oop = [...(g.oop ?? []), set];
  g.reprinted = (g.reprinted ?? []).filter((s) => s !== set);
  notify(g, '🏭', `${SETS[set].name} is out of print`, `Distributors have sold their last ${SETS[set].name}. No more wholesale, stores rarely restock, and sealed should slowly climb from here.`);
  log(g, 'info', `🏭 ${SETS[set].name} is out of print — sealed will slowly climb.`);
}

/** A reprint: the set is back in print, sealed and its singles drop. Returns the news text. */
export function reprint(g: GameState, set: SetId): string {
  const b = baseSet(set);
  const wasOut = !inPrint(g, b);
  if (wasOut) {
    g.oop = (g.oop ?? []).filter((s) => s !== b);
    if (SETS[b].date && SETS[b].date! < IN_PRINT_FROM) g.reprinted = [...(g.reprinted ?? []), b];
  }
  g.cardHype = g.cardHype ?? {};
  g.cardHype[b] = Math.round((g.cardHype[b] ?? 1) * 0.85 * 1000) / 1000;
  return wasOut
    ? `The publisher is reprinting ${SETS[b].name}: it's back in print. Sealed dropped 20% and its singles 15% — wholesale is back.`
    : `The publisher announced another print run of ${SETS[b].name}. Sealed dropped 20% and its singles 15% — good time to buy, bad time to sell.`;
}

/** Once a day: fade your market impact and set moves, move each game's mood, maybe end a print run. */
export function marketDay(g: GameState): void {
  for (const [k, v] of Object.entries(g.flow ?? {})) {
    const f = v * 0.7;
    if (Math.abs(f) < 0.005) delete g.flow[k];
    else g.flow[k] = Math.round(f * 10000) / 10000;
  }
  for (const [s, v] of Object.entries(g.cardHype ?? {})) {
    const h = 1 + ((v ?? 1) - 1) * 0.92;
    if (Math.abs(h - 1) < 0.01) delete g.cardHype[s];
    else g.cardHype[s] = Math.round(h * 1000) / 1000;
  }
  for (const x of GAMES) stepCycle(g, x.id);
  if (g.day > 8 && random() < 0.05) goOutOfPrint(g);
}
