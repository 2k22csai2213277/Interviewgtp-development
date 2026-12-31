import { beforeEach, describe, expect, it } from "vitest";
import {
  clearLastActive,
  getLastActiveAt,
  IDLE_SESSION_TIMEOUT_MS,
  LAST_ACTIVE_THROTTLE_MS,
  recordLastActive,
  SESSION_LAST_ACTIVE_KEY,
  isSessionTimedOut
} from "../lib/sessionTimeout";

describe("sessionTimeout helper", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("returns null and not timed out when no timestamp is stored", () => {
    expect(getLastActiveAt()).toBeNull();
    expect(isSessionTimedOut(Date.now())).toBe(false);
  });

  it("ignores invalid stored values", () => {
    window.localStorage.setItem(SESSION_LAST_ACTIVE_KEY, "not-a-number");
    expect(getLastActiveAt()).toBeNull();
    expect(isSessionTimedOut(Date.now())).toBe(false);
  });

  it("throttles normal activity updates to once per interval unless forced", () => {
    const start = 1_700_000_000_000;
    recordLastActive(start, true);
    expect(getLastActiveAt()).toBe(start);

    // Within throttle window: should NOT update
    recordLastActive(start + LAST_ACTIVE_THROTTLE_MS - 1_000);
    expect(getLastActiveAt()).toBe(start);

    // Forced update: updates immediately
    recordLastActive(start + 5_000, true);
    expect(getLastActiveAt()).toBe(start + 5_000);

    // Past throttle window: updates normally
    recordLastActive(start + 5_000 + LAST_ACTIVE_THROTTLE_MS + 100);
    expect(getLastActiveAt()).toBe(start + 5_000 + LAST_ACTIVE_THROTTLE_MS + 100);
  });

  it("reports timed out only after IDLE_SESSION_TIMEOUT_MS has elapsed", () => {
    const start = 1_700_000_000_000;
    recordLastActive(start, true);

    expect(isSessionTimedOut(start + IDLE_SESSION_TIMEOUT_MS - 1)).toBe(false);
    expect(isSessionTimedOut(start + IDLE_SESSION_TIMEOUT_MS)).toBe(false);
    expect(isSessionTimedOut(start + IDLE_SESSION_TIMEOUT_MS + 1)).toBe(true);
  });

  it("clears the stored timestamp on sign out", () => {
    recordLastActive(1_700_000_000_000, true);
    clearLastActive();
    expect(getLastActiveAt()).toBeNull();
  });
});
