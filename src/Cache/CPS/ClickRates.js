/** Section: Click rates, measured separately for normal play and for click buffs (Click frenzy) */

/** Half-life, in seconds of normal play, of the normal click rate */
export const NormalHalfLife = 600;
/** Half-life, in seconds spent in click buffs, of the click buff rate (a few click frenzies) */
export const BuffHalfLife = 90;
/** Seconds of data needed before a rate is used */
export const MinNormalSecs = 30;
export const MinBuffSecs = 5;

let lastClicks;
let lastTime;

/**
 * Adds a sample to a decaying click total, so recent play counts the most
 * @param   {object}  stat      {clicks, secs} so far
 * @param   {number}  clicks    Clicks in the new sample
 * @param   {number}  secs      Seconds in the new sample
 * @param   {number}  halfLife  Seconds after which old data counts half
 * @returns {object}  The new {clicks, secs}
 */
export function AddClickSample(stat, clicks, secs, halfLife) {
  const decay = 0.5 ** (secs / halfLife);
  return { clicks: stat.clicks * decay + clicks, secs: stat.secs * decay + secs };
}

/**
 * Clicks per second of a decaying total, or undefined while there is too little data
 * @param   {object}  stat      {clicks, secs}
 * @param   {number}  minSecs   Seconds of data needed
 * @returns {number|undefined}  The rate
 */
export function RateOf(stat, minSecs) {
  if (!stat || stat.secs < minSecs) return undefined;
  return stat.clicks / stat.secs;
}

/** Product of the click multipliers of active buffs (777 during Click frenzy) */
export function ClickBuffMult() {
  let mult = 1;
  Object.keys(Game.buffs).forEach((i) => {
    if (typeof Game.buffs[i].multClick !== 'undefined') mult *= Game.buffs[i].multClick;
  });
  return mult;
}

function SavedRates() {
  const saveData = Game.mods.cookieMonsterFramework.saveData.cookieMonsterMod;
  if (
    typeof saveData.clickRates !== 'object' ||
    saveData.clickRates === null ||
    typeof saveData.clickRates.normal !== 'object' ||
    typeof saveData.clickRates.buff !== 'object'
  ) {
    saveData.clickRates = { normal: { clicks: 0, secs: 0 }, buff: { clicks: 0, secs: 0 } };
  }
  return saveData.clickRates;
}

/**
 * Records the clicks since the last call as normal or click buff play.
 * Called once a second by CM.Cache.LoopCache(); the totals are kept in the save
 * so click frenzy data survives a reload.
 */
export function UpdateClickRates() {
  const now = Date.now() / 1000;
  const clicks = Game.cookieClicks;
  if (lastTime === undefined || clicks < lastClicks) {
    lastTime = now;
    lastClicks = clicks;
    return;
  }
  const secs = now - lastTime;
  if (secs < 1) return;
  const newClicks = clicks - lastClicks;
  lastTime = now;
  lastClicks = clicks;
  // Skip long gaps (tab asleep) and Cursed finger, where clicking works differently
  if (secs > 5 || Game.hasBuff('Cursed finger')) return;

  const rates = SavedRates();
  if (ClickBuffMult() > 1) rates.buff = AddClickSample(rates.buff, newClicks, secs, BuffHalfLife);
  else rates.normal = AddClickSample(rates.normal, newClicks, secs, NormalHalfLife);
}

/**
 * The measured click rates. The click buff rate falls back to the normal rate
 * until a click frenzy has been seen.
 * @returns {object}  {normal, buff, buffMeasured}; normal is undefined with too little data
 */
export function GetClickRates() {
  const rates = SavedRates();
  const normal = RateOf(rates.normal, MinNormalSecs);
  const buff = RateOf(rates.buff, MinBuffSecs);
  return { normal, buff: buff === undefined ? normal : buff, buffMeasured: buff !== undefined };
}
