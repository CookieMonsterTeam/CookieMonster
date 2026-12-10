/** Section: Estimated golden cookie income, so golden cookie upgrades get a PP */

import { ClickBuffMult, GetClickRates } from '../CPS/ClickRates.js';
import GetCPSBuffMult from '../CPS/GetCPSBuffMult.js';

/** Click power multiplier of a Click frenzy */
export const ClickFrenzyMult = 777;

/** Upgrades whose only (or main) benefit is more or better golden cookies */
export const GoldenCookieUpgrades = [
  'Lucky day',
  'Serendipity',
  'Get lucky',
  'Golden goose egg',
  'Heavenly luck',
  'Lasting fortune',
  'Decisive fate',
  'Lucky digit',
  'Lucky number',
  'Lucky payout',
  'Green yeast digestives',
  'Dragon fang',
];

const spawnWaitCache = {};

/**
 * Average seconds between golden cookie spawns, matching Game.updateShimmers:
 * after minTime frames, each frame spawns with chance ((time - min) / (max - min)) ^ 5
 * @param   {number}  minFrames   Game.shimmerTypes.golden.minTime
 * @param   {number}  maxFrames   Game.shimmerTypes.golden.maxTime
 * @returns {number}  The expected wait in seconds
 */
export function MeanSpawnSeconds(minFrames, maxFrames, fps = 30) {
  const key = `${minFrames}|${maxFrames}|${fps}`;
  if (spawnWaitCache[key] === undefined) {
    const span = Math.max(1, maxFrames - minFrames);
    let survive = 1;
    let expected = 0;
    let t = minFrames;
    while (survive > 1e-12) {
      t += 1;
      const p = Math.min(1, ((t - minFrames) / span) ** 5);
      expected += survive * p * t;
      survive *= 1 - p;
    }
    spawnWaitCache[key] = expected / fps;
  }
  return spawnWaitCache[key];
}

/**
 * Returns a "has" function: like Game.Has, but also treats the named upgrade as owned.
 * This lets us price an upgrade without changing any game data.
 * @param   {string}    extra   Name of an upgrade to treat as bought (optional)
 * @returns {function}  (name) => boolean
 */
export function HasWith(extra) {
  return (name) => name === extra || Boolean(Game.Has(name));
}

/**
 * Golden cookie spawn time in frames, a copy of Game.shimmerTypes.golden.getTimeMod
 * for a non-wrath cookie with no chain running
 * @param   {number}    m     Minutes (5 for minTime, 15 for maxTime)
 * @param   {function}  has   Upgrade check, see HasWith
 * @returns {number}    Frames
 */
export function GoldenTimeMod(m, has) {
  let mod = m;
  if (has('Lucky day')) mod /= 2;
  if (has('Serendipity')) mod /= 2;
  if (has('Golden goose egg')) mod *= 0.95;
  if (has('Heavenly luck')) mod *= 0.95;
  if (has('Green yeast digestives')) mod *= 0.99;
  mod *= 1 - Game.auraMult('Arcane Aura') * 0.05;
  if (Game.hasBuff('Sugar blessing')) mod *= 0.9;
  if (Game.season === 'easter' && has('Starspawn')) mod *= 0.98;
  else if (Game.season === 'halloween' && has('Starterror')) mod *= 0.98;
  else if (Game.season === 'valentines' && has('Starlove')) mod *= 0.98;
  else if (Game.season === 'fools' && has('Startrade')) mod *= 0.95;
  mod *= 1 / Game.eff('goldenCookieFreq');
  if (Game.hasGod) {
    let godLvl = Game.hasGod('industry');
    if (godLvl === 1) mod *= 1.1;
    else if (godLvl === 2) mod *= 1.06;
    else if (godLvl === 3) mod *= 1.03;
    godLvl = Game.hasGod('mother');
    if (godLvl === 1) mod *= 1.15;
    else if (godLvl === 2) mod *= 1.1;
    else if (godLvl === 3) mod *= 1.05;
    if (Game.season !== '') {
      godLvl = Game.hasGod('seasons');
      if (Game.season !== 'fools') {
        if (godLvl === 1) mod *= 0.97;
        else if (godLvl === 2) mod *= 0.98;
        else if (godLvl === 3) mod *= 0.99;
      } else if (godLvl === 1) mod *= 0.955;
      else if (godLvl === 2) mod *= 0.97;
      else if (godLvl === 3) mod *= 0.985;
    }
  }
  if (has('Gold hoard')) mod = 0.01;
  return Math.ceil(Game.fps * 60 * mod);
}

/** Golden cookie effect-duration multiplier, as in the golden cookie popFunc */
function EffectDurMod(has) {
  let mod = 1;
  if (has('Get lucky')) mod *= 2;
  if (has('Lasting fortune')) mod *= 1.1;
  if (has('Lucky digit')) mod *= 1.01;
  if (has('Lucky number')) mod *= 1.01;
  if (has('Green yeast digestives')) mod *= 1.01;
  if (has('Lucky payout')) mod *= 1.01;
  mod *= 1 + Game.auraMult('Epoch Manipulator') * 0.05;
  mod *= Game.eff('goldenCookieEffDur');
  if (Game.hasGod) {
    const godLvl = Game.hasGod('decadence');
    if (godLvl === 1) mod *= 1.07;
    else if (godLvl === 2) mod *= 1.05;
    else if (godLvl === 3) mod *= 1.02;
  }
  return mod;
}

/** Golden cookie gain multiplier (applies to Lucky payouts) */
function GainMult(has) {
  let mult = 1 + Game.auraMult('Ancestral Metamorphosis') * 0.1;
  if (has('Green yeast digestives')) mult *= 1.01;
  if (has('Dragon fang')) mult *= 1.03;
  mult *= Game.eff('goldenCookieGain');
  return mult;
}

let lastBaseClick = 0;

/** Cookies per click with no click or CpS buffs active */
function BaseClick() {
  if (!Game.hasBuff('Cursed finger')) {
    lastBaseClick = Game.computedMouseCps / (ClickBuffMult() * GetCPSBuffMult());
  }
  return lastBaseClick;
}

/**
 * Expected cookies from one (non-wrath) golden cookie, clicked right away.
 * Counts Frenzy, Lucky, Building special and Click frenzy. Click frenzy uses your
 * measured click rate during click frenzies (minus what you'd click anyway), so it
 * is 0 until Cookie Monster has seen you click. Chain cookies and cookie storms are
 * left at 0, so this is a conservative estimate.
 * @param   {function}  has   Upgrade check, see HasWith
 * @returns {object}  {value, clickFrenzyChance, clickFrenzySecs}
 */
function GoldenCookieOutcome(has) {
  const baseCps = Game.cookiesPs / GetCPSBuffMult();
  const dur = EffectDurMod(has);

  const frenzy = baseCps * 6 * Math.ceil(77 * dur);
  const lucky = GainMult(has) * Math.min(Game.cookies * 0.15, baseCps * 60 * 15) + 13;

  const bigBuildings = Object.keys(Game.Objects).filter((i) => Game.Objects[i].amount >= 10);
  let buildingSpecial = frenzy; // the game falls back to Frenzy when no building has 10+
  if (bigBuildings.length > 0) {
    const time = Math.ceil(30 * dur);
    buildingSpecial =
      bigBuildings.reduce((sum, i) => sum + (Game.Objects[i].amount / 10) * baseCps * time, 0) /
      bigBuildings.length;
  }

  const clickFrenzySecs = Math.ceil(13 * dur);
  const rates = GetClickRates();
  const clickFrenzy =
    BaseClick() *
    clickFrenzySecs *
    Math.max(0, ClickFrenzyMult * (rates.buff || 0) - (rates.normal || 0));

  // Optional entries added to the effect list, each with its chance (see popFunc)
  const options = [
    { chance: Game.cookiesEarned >= 100000 ? 0.03 : 0, values: [0, 0] }, // chain cookie, cookie storm
    { chance: 0.1 * (Game.hasBuff('Dragonflight') ? 0.05 : 1), values: [clickFrenzy], cf: true },
    { chance: Game.BuildingsOwned >= 10 ? 0.25 : 0, values: [buildingSpecial] },
  ];

  // Walk every combination of optional entries being added or not
  const combos = options.reduce(
    (acc, opt) =>
      acc.flatMap((c) => [
        { weight: c.weight * (1 - opt.chance), values: c.values, cf: c.cf },
        { weight: c.weight * opt.chance, values: [...c.values, ...opt.values], cf: c.cf || opt.cf },
      ]),
    [{ weight: 1, values: [frenzy, lucky], cf: false }],
  );
  let value = 0;
  let clickFrenzyChance = 0;
  combos.forEach((c) => {
    if (c.weight > 0) {
      value += (c.weight * c.values.reduce((a, b) => a + b, 0)) / c.values.length;
      if (c.cf) clickFrenzyChance += c.weight / c.values.length;
    }
  });
  return { value, clickFrenzyChance, clickFrenzySecs };
}

/**
 * Average seconds between golden cookies, or 0 if they can't spawn.
 * An active chain is ignored so the estimate doesn't jump.
 * @param   {function}  has   Upgrade check, see HasWith
 */
function GoldenCookieWait(has) {
  if (!Game.shimmerTypes.golden.spawnConditions()) return 0;
  return MeanSpawnSeconds(GoldenTimeMod(5, has), GoldenTimeMod(15, has), Game.fps);
}

/**
 * Expected golden cookie income per second
 * @param   {function}  has   Upgrade check, see HasWith
 */
function GoldenCookieIncomePerSecond(has) {
  const wait = GoldenCookieWait(has);
  if (!wait) return 0;
  return GoldenCookieOutcome(has).value / wait;
}

/**
 * Fraction of the time a Click frenzy is running, if every golden cookie is clicked
 * @returns {number}  Between 0 and 1
 */
export function ClickFrenzyUptime() {
  const has = HasWith();
  const wait = GoldenCookieWait(has);
  if (!wait) return 0;
  const { clickFrenzyChance, clickFrenzySecs } = GoldenCookieOutcome(has);
  return Math.min(1, (clickFrenzyChance * clickFrenzySecs) / wait);
}

/**
 * Extra cookies per second, on average, from buying a golden cookie upgrade,
 * assuming every golden cookie is clicked.
 * @param   {string}  upgradeName   Name of the upgrade
 * @returns {number}  The estimated gain in cookies per second (0 if none)
 */
export default function GoldenCookieIncomeGain(upgradeName) {
  const upgrade = Game.Upgrades[upgradeName];
  if (!upgrade || upgrade.bought || !GoldenCookieUpgrades.includes(upgradeName)) return 0;
  const without = GoldenCookieIncomePerSecond(HasWith());
  const withIt = GoldenCookieIncomePerSecond(HasWith(upgradeName));
  const gain = withIt - without;
  return Number.isFinite(gain) && gain > 0 ? gain : 0;
}
