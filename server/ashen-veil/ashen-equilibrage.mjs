#!/usr/bin/env node
// Reproducible 120-match 4v4 balance matrix runner against docs/games/ashen-veil/src/core/sim.mjs.
// Outputs JSON summary + compact Markdown table flagging outliers outside 45-55% and 40-60%.

import {
  TICK_DT,
  arenaVariants,
  createSquadMatch,
  stepSquad,
} from '../../docs/games/ashen-veil/src/core/sim.mjs';

const SCENARIOS = [
  // 1) Mirror baseline across all 4 variants (24 matches: 6 per variant)
  ...arenaVariants.map((variant) => ({
    id: `mirror_${variant}`,
    label: `Mirror (${variant})`,
    matches: 6,
    variant,
    teamA: null,
    teamB: null,
  })),
  // 2) Weapon archetypes (48 matches: 16 per matchup)
  {
    id: 'sword_vs_bow',
    label: 'All Sword vs All Bow',
    matches: 16,
    variant: 'standard',
    teamA: { weapon: 'sword', armor: 'plate', form: 'broad' },
    teamB: { weapon: 'bow', armor: 'tunic', form: 'light' },
  },
  {
    id: 'bow_vs_sword',
    label: 'All Bow vs All Sword',
    matches: 16,
    variant: 'standard',
    teamA: { weapon: 'bow', armor: 'tunic', form: 'light' },
    teamB: { weapon: 'sword', armor: 'plate', form: 'broad' },
  },
  {
    id: 'plate_vs_tunic',
    label: 'Plate/Broad vs Tunic/Light (mixed)',
    matches: 16,
    variant: 'standard',
    teamA: { armor: 'plate', form: 'broad' },
    teamB: { armor: 'tunic', form: 'light' },
  },
  // 3) Asymmetric terrain balance checks (48 matches: 16 per variant)
  {
    id: 'bridge_sword_vs_bow',
    label: 'Bridge: Sword vs Bow',
    matches: 16,
    variant: 'bridge',
    teamA: { weapon: 'sword', armor: 'plate', form: 'broad' },
    teamB: { weapon: 'bow', armor: 'tunic', form: 'light' },
  },
  {
    id: 'pillars_sword_vs_bow',
    label: 'Pillars: Sword vs Bow',
    matches: 16,
    variant: 'pillars',
    teamA: { weapon: 'sword', armor: 'plate', form: 'broad' },
    teamB: { weapon: 'bow', armor: 'tunic', form: 'light' },
  },
  {
    id: 'embers_sword_vs_bow',
    label: 'Embers: Sword vs Bow',
    matches: 16,
    variant: 'embers',
    teamA: { weapon: 'sword', armor: 'plate', form: 'broad' },
    teamB: { weapon: 'bow', armor: 'tunic', form: 'light' },
  },
];

const TEAM_A_LABELS = ['J1', 'J2', 'IA A1', 'IA A2'];
const TEAM_B_LABELS = ['J3', 'J4', 'IA B1', 'IA B2'];
const MAX_TICKS = 60 * 120; // 120 s max duration

function buildLoadouts(teamA, teamB) {
  const loadouts = {};
  if (teamA) {
    for (const lb of TEAM_A_LABELS) loadouts[lb] = { ...teamA };
  }
  if (teamB) {
    for (const lb of TEAM_B_LABELS) loadouts[lb] = { ...teamB };
  }
  return loadouts;
}

export function runBalanceMatrix() {
  const results = [];
  let totalMatches = 0;
  let globalSeed = 1001;

  for (const sc of SCENARIOS) {
    let aWins = 0;
    let bWins = 0;
    let draws = 0;
    let durationSum = 0;
    let deflectSum = 0;
    let interceptSum = 0;

    for (let i = 0; i < sc.matches; i++) {
      const seed = globalSeed++;
      const match = createSquadMatch({
        mode: '4v4',
        variant: sc.variant,
        seed,
        practice: true,
        randomizePositions: true,
        loadouts: buildLoadouts(sc.teamA, sc.teamB),
      });

      // Pass remote={} so all 8 fighters run deterministic squadAI symmetrically.
      for (let t = 0; t < MAX_TICKS && match.result === null; t++) {
        stepSquad(match, {}, [], 'arcane', TICK_DT, {});
      }

      if (match.result === 1) aWins += 1;
      else if (match.result === -1) bWins += 1;
      else draws += 1;

      durationSum += match.time;
      deflectSum += match.deflections;
      interceptSum += match.intercepts;
      totalMatches += 1;
    }

    const aWinPct = Number(((aWins / sc.matches) * 100).toFixed(1));
    const bWinPct = Number(((bWins / sc.matches) * 100).toFixed(1));
    const outlier40_60 = aWinPct < 40 || aWinPct > 60;
    const outlier45_55 = !outlier40_60 && (aWinPct < 45 || aWinPct > 55);
    const flag = outlier40_60 ? 'OUTLIER(40-60)' : outlier45_55 ? 'WATCH(45-55)' : 'BALANCED';

    results.push({
      id: sc.id,
      label: sc.label,
      matches: sc.matches,
      aWins,
      bWins,
      draws,
      aWinPct,
      bWinPct,
      avgDurationSec: Number((durationSum / sc.matches).toFixed(2)),
      avgDeflections: Number((deflectSum / sc.matches).toFixed(2)),
      avgIntercepts: Number((interceptSum / sc.matches).toFixed(2)),
      flag,
    });
  }

  return { totalMatches, results };
}

function formatMarkdown(report) {
  const lines = [
    '| Scenario | Matches | A Win % | B Win % | Draws | Avg Dur (s) | Avg Defl | Avg Int | Status |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---|',
  ];
  for (const r of report.results) {
    lines.push(
      `| ${r.label} | ${r.matches} | ${r.aWinPct.toFixed(1)}% | ${r.bWinPct.toFixed(1)}% | ${r.draws} | ${r.avgDurationSec.toFixed(2)} | ${r.avgDeflections.toFixed(2)} | ${r.avgIntercepts.toFixed(2)} | ${r.flag} |`,
    );
  }
  return lines.join('\n');
}

const report = runBalanceMatrix();
console.log(formatMarkdown(report));
console.log('');
console.log(JSON.stringify(report, null, 2));
