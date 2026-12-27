// Frame data (60 fps) and character definitions.
const mid = (o) => ({ type: 'mid', stun: 17, kb: 0.4, ...o });

const normals = (d) => ({
  L1: {
    id: 'L1', name: 'Jab', clip: 'L1', total: 18, cancelFrom: 8, advance: [2, 6, 2.5],
    hits: [mid({ from: 5, to: 7, x: 0.2, y: 1.0, w: 0.9, h: 0.5, dmg: 40 + d })],
    chain: { light: 'L2', heavy: 'H', sp1: 'sp1', sp2: 'sp2' },
  },
  L2: {
    id: 'L2', name: 'Hook', clip: 'L2', total: 22, cancelFrom: 9,
    hits: [mid({ from: 6, to: 8, x: 0.2, y: 0.9, w: 0.95, h: 0.6, dmg: 50 + d, stun: 19, kb: 0.45 })],
    advance: [5, 9, 3],
    chain: { light: 'L3', heavy: 'H', sp1: 'sp1', sp2: 'sp2' },
  },
  L3: {
    id: 'L3', name: 'Launcher', clip: 'L3', total: 30, cancelFrom: 13,
    hits: [mid({ from: 8, to: 11, x: 0.15, y: 0.5, w: 0.95, h: 1.3, dmg: 70 + d, stun: 30, kb: 2.5, lift: 9.5 })],
    chain: { heavy: 'H', sp1: 'sp1' },
  },
  cL: {
    id: 'cL', name: 'Low Kick', clip: 'cL', total: 20, cancelFrom: 9,
    hits: [mid({ from: 5, to: 7, x: 0.2, y: 0, w: 0.95, h: 0.45, dmg: 40 + d, stun: 16, kb: 0.4, type: 'low' })],
    chain: { heavy: 'cH', sp1: 'sp1', sp2: 'sp2' },
  },
  cH: {
    id: 'cH', name: 'Rising Upper', clip: 'cH', total: 30, cancelFrom: 12,
    hits: [mid({ from: 7, to: 10, x: 0.1, y: 0.6, w: 0.8, h: 1.4, dmg: 80 + d, stun: 30, kb: 1.5, lift: 11 })],
    chain: { sp1: 'sp1' },
  },
  airL: {
    id: 'airL', name: 'Jump Kick', clip: 'airL', total: 40, air: true,
    hits: [mid({ from: 4, to: 16, x: 0.1, y: 0.1, w: 0.95, h: 0.8, dmg: 50 + d, stun: 16, kb: 0.6, type: 'high' })],
  },
  airH: {
    id: 'airH', name: 'Dive Kick', clip: 'airH', total: 60, air: true,
    hits: [mid({ from: 5, to: 40, x: 0.05, y: -0.3, w: 0.95, h: 0.9, dmg: 80 + d, stun: 20, kb: 3, lift: 3.5, type: 'high' })],
  },
});

export const CHARS = {
  naruto: {
    id: 'naruto',
    name: 'NARUTO',
    title: 'Shinobi de Konoha',
    maxForm: 1,
    forms: ['Base', 'Kurama Chakra Mode'],
    colors: { main: '#fb923c', aura: ['#f97316', '#ff4500'] },
    moves: {
      ...normals(0),
      H: {
        id: 'H', name: 'Thrust Kick', clip: 'H', total: 34,
        hits: [mid({ from: 10, to: 13, x: 0.2, y: 0.6, w: 1.05, h: 0.9, dmg: 95, stun: 26, kb: 8, lift: 4.5 })],
      },
      sp1: {
        id: 'sp1', name: 'RASENGAN', clip: 'sp1', total: 52, advance: [18, 30, 13], armor: [4, 20],
        hits: [
          mid({ from: 18, to: 32, multi: 3, x: 0.2, y: 0.6, w: 0.95, h: 0.9, dmg: 30, stun: 24, kb: 0.1 }),
          mid({ from: 33, to: 37, x: 0.2, y: 0.6, w: 1.0, h: 0.9, dmg: 90, stun: 30, kb: 8, lift: 6 }),
        ],
      },
      sp2: {
        id: 'sp2', name: 'SHADOW CLONE STRIKE', clip: 'sp2', total: 30, kiCost: 25, spawn: { frame: 14, kind: 'clone' },
      },
      ult: {
        id: 'ult', name: 'RASENSHURIKEN', clip: 'ult', total: 70, super: true, invuln: [0, 46], spawn: { frame: 34, kind: 'shuriken' },
      },
    },
  },
  goku: {
    id: 'goku',
    name: 'SON GOKU',
    title: 'Saiyan de la Terre',
    maxForm: 2,
    forms: ['Base', 'Super Saiyan', 'Super Saiyan Blue'],
    colors: { main: '#facc15', aura: ['#fde047', '#38bdf8'] },
    moves: {
      ...normals(5),
      L3: {
        id: 'L3', name: 'Roundhouse', clip: 'L3', total: 31, cancelFrom: 13,
        hits: [mid({ from: 9, to: 12, x: 0.2, y: 0.6, w: 1.0, h: 1.0, dmg: 75, stun: 26, kb: 8, lift: 3.5 })],
        chain: { heavy: 'H', sp1: 'sp1' },
      },
      H: {
        id: 'H', name: 'Axe Smash', clip: 'H', total: 36,
        hits: [mid({ from: 14, to: 17, x: 0.15, y: 0.6, w: 0.9, h: 1.4, dmg: 105, stun: 30, kb: 1.5, lift: 6.5 })],
      },
      sp1: {
        id: 'sp1', name: 'KAMEHAMEHA', clip: 'sp1', total: 58, holdAt: 18, holdMax: 36,
        hits: [mid({ from: 22, to: 40, multi: 4, beam: true, x: 0.3, y: 0.7, w: 40, h: 0.9, dmg: 30, stun: 26, kb: 3.5, chip: 4 })],
      },
      sp2: {
        id: 'sp2', name: 'INSTANT TRANSMISSION', clip: 'sp2', total: 42, teleport: 7, invuln: [0, 11], kiCost: 25,
        hits: [mid({ from: 14, to: 18, x: 0.15, y: 0.4, w: 1.05, h: 1.3, dmg: 100, stun: 26, kb: 9, lift: 5 })],
      },
      ult: {
        id: 'ult', name: 'SUPER KAMEHAMEHA', clip: 'ult', total: 100, super: true, invuln: [0, 88],
        hits: [mid({ from: 50, to: 86, multi: 4, beam: true, x: 0.3, y: 0.3, w: 40, h: 1.6, dmg: 48, stun: 28, kb: 4, chip: 8 })],
      },
    },
  },
};
