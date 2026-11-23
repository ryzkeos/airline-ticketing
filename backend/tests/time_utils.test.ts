import { describe, expect, it } from "vitest";
import { is_valid_time_zone, local_to_utc, minutes_between } from "../src/shared/utils/time_utils.js";

describe("time zones", () => {
  it("knows real zone names", () => {
    expect(is_valid_time_zone("Asia/Manila")).toBe(true);
    expect(is_valid_time_zone("Mars/Base")).toBe(false);
    expect(is_valid_time_zone("")).toBe(false);
  });
});

describe("local_to_utc", () => {
  it("converts a manila time (utc+8, no daylight saving)", () => {
    expect(local_to_utc("2027-03-01T09:00", "Asia/Manila")?.toISOString()).toBe("2027-03-01T01:00:00.000Z");
    expect(local_to_utc("2027-03-01 00:30:15", "Asia/Manila")?.toISOString()).toBe("2027-02-28T16:30:15.000Z");
  });

  it("handles daylight saving on both sides of the change", () => {
    // new york moves clocks forward on 2027-03-14
    expect(local_to_utc("2027-03-13T12:00", "America/New_York")?.toISOString()).toBe("2027-03-13T17:00:00.000Z");
    expect(local_to_utc("2027-03-15T12:00", "America/New_York")?.toISOString()).toBe("2027-03-15T16:00:00.000Z");
  });

  it("handles zones ahead of and behind utc", () => {
    expect(local_to_utc("2027-06-01T12:00", "UTC")?.toISOString()).toBe("2027-06-01T12:00:00.000Z");
    expect(local_to_utc("2027-06-01T12:00", "Asia/Tokyo")?.toISOString()).toBe("2027-06-01T03:00:00.000Z");
    expect(local_to_utc("2027-06-01T12:00", "Asia/Kolkata")?.toISOString()).toBe("2027-06-01T06:30:00.000Z");
  });

  it("returns null for text that is not a real date and time", () => {
    expect(local_to_utc("tomorrow", "UTC")).toBeNull();
    expect(local_to_utc("2027-02-30T10:00", "UTC")).toBeNull();
    expect(local_to_utc("2027-01-01T25:00", "UTC")).toBeNull();
    expect(local_to_utc("2027-01-01", "UTC")).toBeNull();
  });

  it("measures minutes between two instants", () => {
    expect(minutes_between(new Date("2027-03-01T01:00:00Z"), new Date("2027-03-01T02:35:00Z"))).toBe(95);
  });
});
