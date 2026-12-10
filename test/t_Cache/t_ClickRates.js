import { expect } from 'chai';
import { describe, it } from 'mocha';

import { AddClickSample, RateOf } from '../../src/Cache/CPS/ClickRates.js';

describe('AddClickSample', () => {
  it('Old data counts half after one half-life', () => {
    const stat = AddClickSample({ clicks: 100, secs: 100 }, 0, 10, 10);
    expect(stat.clicks).to.be.closeTo(50, 1e-9);
    expect(stat.secs).to.be.closeTo(60, 1e-9);
  });
});

describe('RateOf', () => {
  it('Is undefined with too little data', () => {
    expect(RateOf({ clicks: 10, secs: 2 }, 5)).to.equal(undefined);
  });
  it('Is clicks per second', () => {
    expect(RateOf({ clicks: 60, secs: 10 }, 5)).to.equal(6);
  });
});
