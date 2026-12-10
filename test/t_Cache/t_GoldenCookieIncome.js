import { expect } from 'chai';
import { after, before, describe, it } from 'mocha';

import GoldenCookieIncomeGain, {
  GoldenTimeMod,
  HasWith,
  MeanSpawnSeconds,
} from '../../src/Cache/PriceAndIncome/GoldenCookieIncome.js';

/** A small fake Game, deep-frozen except for mod save data, so any write throws */
function FakeGame(owned) {
  const deepFreeze = (o) => {
    Object.values(o).forEach((v) => {
      if (v && typeof v === 'object') deepFreeze(v);
    });
    return Object.freeze(o);
  };
  const upgrades = {};
  ['Lucky day', 'Serendipity', 'Get lucky', 'Gold hoard'].forEach((n) => {
    upgrades[n] = { bought: owned.includes(n) ? 1 : 0 };
  });
  const game = deepFreeze({
    Upgrades: upgrades,
    Has: (n) => (upgrades[n] ? upgrades[n].bought : 0),
    auraMult: () => 0,
    hasBuff: () => 0,
    eff: () => 1,
    season: '',
    fps: 30,
    buffs: {},
    cookiesPs: 1000,
    cookies: 1e9,
    cookiesEarned: 0, // no chain cookies or storms
    computedMouseCps: 10,
    BuildingsOwned: 0,
    Objects: {},
    shimmerTypes: { golden: { spawnConditions: () => true, chain: 0 } },
  });
  return { ...game, mods: { cookieMonsterFramework: { saveData: { cookieMonsterMod: {} } } } };
}

describe('MeanSpawnSeconds', () => {
  it('Base golden cookie wait is between 5 and 15 minutes', () => {
    const wait = MeanSpawnSeconds(5 * 60 * 30, 15 * 60 * 30);
    expect(wait).to.be.above(300);
    expect(wait).to.be.below(900);
  });
  it('Halving min and max time (Lucky day) roughly halves the wait', () => {
    // Slightly over half: the per-frame spawn roll gets fewer tries in a shorter window
    const base = MeanSpawnSeconds(5 * 60 * 30, 15 * 60 * 30);
    const luckyDay = MeanSpawnSeconds(2.5 * 60 * 30, 7.5 * 60 * 30);
    expect(luckyDay / base).to.be.within(0.5, 0.55);
  });
  it('Equal min and max spawns right after min', () => {
    expect(MeanSpawnSeconds(30, 30)).to.be.closeTo(31 / 30, 1e-9);
  });
});

describe('GoldenTimeMod', () => {
  let saved;
  before(() => {
    saved = global.Game;
    global.Game = FakeGame([]);
  });
  after(() => {
    global.Game = saved;
  });
  it('Matches the base 5 and 15 minute window', () => {
    const has = HasWith();
    expect(GoldenTimeMod(5, has)).to.equal(5 * 60 * 30);
    expect(GoldenTimeMod(15, has)).to.equal(15 * 60 * 30);
  });
  it('A hypothetical Lucky day halves it without being bought', () => {
    expect(GoldenTimeMod(15, HasWith('Lucky day'))).to.equal(7.5 * 60 * 30);
    expect(global.Game.Upgrades['Lucky day'].bought).to.equal(0);
  });
  it('Lucky day and Serendipity stack', () => {
    const has = (n) => n === 'Lucky day' || n === 'Serendipity';
    expect(GoldenTimeMod(5, has)).to.equal(Math.ceil(30 * 60 * 1.25));
  });
  it('Gold hoard overrides everything', () => {
    expect(GoldenTimeMod(15, HasWith('Gold hoard'))).to.equal(Math.ceil(30 * 60 * 0.01));
  });
});

describe('HasWith', () => {
  let saved;
  before(() => {
    saved = global.Game;
    global.Game = FakeGame(['Get lucky']);
  });
  after(() => {
    global.Game = saved;
  });
  it('Sees owned upgrades and the hypothetical one only', () => {
    const has = HasWith('Lucky day');
    expect(has('Get lucky')).to.equal(true);
    expect(has('Lucky day')).to.equal(true);
    expect(has('Serendipity')).to.equal(false);
    expect(HasWith()('Lucky day')).to.equal(false);
  });
});

describe('GoldenCookieIncomeGain', () => {
  let saved;
  before(() => {
    saved = global.Game;
    global.Game = FakeGame([]);
  });
  after(() => {
    global.Game = saved;
  });
  it('Prices Lucky day without writing to Game (frozen)', () => {
    expect(GoldenCookieIncomeGain('Lucky day')).to.be.above(0);
  });
  it('Lucky day roughly doubles golden cookie income', () => {
    // No buildings or clicks measured: Frenzy and Lucky, plus a 10% chance of a
    // Click frenzy worth 0, so gain = income x (wait ratio - 1)
    const base = MeanSpawnSeconds(5 * 60 * 30, 15 * 60 * 30);
    const luckyDay = MeanSpawnSeconds(2.5 * 60 * 30, 7.5 * 60 * 30);
    const frenzy = 1000 * 6 * 77;
    const lucky = Math.min(1e9 * 0.15, 1000 * 60 * 15) + 13;
    const income = ((0.9 * (frenzy + lucky)) / 2 + (0.1 * (frenzy + lucky)) / 3) / base;
    expect(GoldenCookieIncomeGain('Lucky day')).to.be.closeTo(income * (base / luckyDay - 1), 1e-6);
  });
  it('Gives 0 for an owned or unrelated upgrade', () => {
    global.Game = FakeGame(['Lucky day']);
    expect(GoldenCookieIncomeGain('Lucky day')).to.equal(0);
    expect(GoldenCookieIncomeGain('Not an upgrade')).to.equal(0);
  });
});
