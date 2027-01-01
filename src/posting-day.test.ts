import { expect, test } from "bun:test";
import { postingDay } from "./ledger.ts";

test("reuse the posting day formatter without caching the day itself", () => {
  const original = Intl.DateTimeFormat;
  let constructed = 0;
  Intl.DateTimeFormat = new Proxy(original, {
    construct(target, args, receiver) {
      constructed++;
      return Reflect.construct(target, args, receiver);
    },
  });
  let days: string[];
  try {
    days = [
      "2024-02-28T15:59:59.999Z",
      "2024-02-28T16:00:00.000Z",
      "2024-12-31T16:00:00.000Z",
      "2024-12-31T15:59:59.999Z",
    ].map(ts => postingDay(new Date(ts)));
  } finally {
    Intl.DateTimeFormat = original;
  }
  expect(days).toEqual(["2024-02-28", "2024-02-29", "2025-01-01", "2024-12-31"]);
  // Another test may have warmed the formatter already.
  expect(constructed).toBeLessThanOrEqual(1);
});
