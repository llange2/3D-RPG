import { describe, expect, it } from "vitest";
import { advanceTime, bankInterest, bankInterestPayments, createDefaultParty, MINUTES_PER_DAY, MINUTES_PER_WEEK } from "../../src/sim/party";

// "You work for 10 days" crosses one or two turns of the week; every turn is its own payout, so the log lines all show the same rate.
describe("bank interest is paid once per turn of the week", () => {
  it("splits a stretch of time into one payout per week, summing to the old total", () => {
    expect(bankInterestPayments(1_000_000, 1)).toEqual([5000]);
    expect(bankInterestPayments(1_000_000, 2)).toEqual([5000, 5025]);
    expect(bankInterestPayments(1_000_000, 3).reduce((a, b) => a + b, 0)).toBe(bankInterest(1_000_000, 3));
    expect(bankInterestPayments(0, 3)).toEqual([]);
    expect(bankInterestPayments(100, 3)).toEqual([0, 0, 0]); // 0.5 rounds down
  });

  it("every payout of ten days of work is one week of interest, never two weeks in one line", () => {
    const party = createDefaultParty();
    party.bankGold = 60_000_000;
    const counts = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const vault = party.bankGold;
      const passed = advanceTime(party, 10 * MINUTES_PER_DAY);
      counts.add(passed.interestPayments.length);
      expect(passed.interest).toBe(passed.interestPayments.reduce((a, b) => a + b, 0));
      let v = vault;
      for (const pay of passed.interestPayments) {
        expect(pay / v).toBeGreaterThan(0.0049);
        expect(pay / v).toBeLessThanOrEqual(0.005);
        v += pay;
      }
    }
    expect(counts).toEqual(new Set([1, 2]));
  });

  it("an empty vault logs nothing", () => {
    const party = createDefaultParty();
    party.bankGold = 0;
    expect(advanceTime(party, 3 * MINUTES_PER_WEEK).interestPayments).toEqual([]);
  });
});
