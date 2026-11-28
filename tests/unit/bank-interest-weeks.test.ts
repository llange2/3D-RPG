import { describe, expect, it } from "vitest";
import { advanceTime, createDefaultParty, MINUTES_PER_DAY } from "../../src/sim/party";

// "You work for 10 days" crosses one or two turns of the week, so the payout alternates at an unchanged rate; the log names the weeks.
describe("bank interest names the weeks it covers", () => {
  it("reports one or two weeks for ten days of work, matching the payout", () => {
    const party = createDefaultParty();
    party.bankGold = 60_000_000;
    const seen = new Set<number>();
    let lastPayout = 0;
    for (let i = 0; i < 12; i++) {
      const passed = advanceTime(party, 10 * MINUTES_PER_DAY);
      if (passed.interest === 0) {
        expect(passed.interestWeeks).toBe(0);
        continue;
      }
      seen.add(passed.interestWeeks);
      lastPayout = passed.interest;
      expect(passed.interest / party.bankGold).toBeGreaterThan(0.004 * passed.interestWeeks);
    }
    expect(seen).toEqual(new Set([1, 2]));
    expect(lastPayout).toBeGreaterThan(0);
  });
});
