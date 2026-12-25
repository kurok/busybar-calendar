import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { countdown, demoView, liveView, parseReading, readSettings } from "../src/state.ts";

test("launches an explicitly labeled demo only with empty settings", () => {
  deepEqual(readSettings({ endpoint: "", token: "" }), { mode: "demo" });
  deepEqual(readSettings(null), { mode: "offline" });
  deepEqual(readSettings({ endpoint: "http://192.168.1.12:8765/v1/calendar" }), { mode: "offline" });
  deepEqual(readSettings({ endpoint: "http://192.168.1.12:8765/v1/calendar", token: "abc" }), {
    mode: "live",
    endpoint: "http://192.168.1.12:8765/v1/calendar",
    token: "abc",
  });
  deepEqual(readSettings({ endpoint: "http://public.example/v1/calendar", token: "abc" }), {
    mode: "offline",
  });
});

test("demo counts down to a synthetic meeting and switches to its active phase", () => {
  deepEqual(demoView(0, 0), { state: "upcoming", seconds: 87, label: "DEMO NEXT" });
  deepEqual(demoView(0, 87_000), { state: "active", seconds: 120, label: "DEMO BUSY" });
});

test("counts down locally and expires a reading at its deadline", () => {
  const reading = parseReading({ state: "upcoming", seconds: 65, title: "Design sync" }, 1000);
  deepEqual(liveView(reading, 2000), { state: "upcoming", seconds: 64, label: "NEXT Design sync" });
  deepEqual(liveView(reading, 66_000), { state: "connecting" });
});

test("handles invalid, unavailable and empty feed responses", () => {
  equal(parseReading({ state: "active", seconds: -5 }, 0), null);
  equal(parseReading({ state: "active", seconds: 3.5 }, 0), null);
  deepEqual(liveView(null, 0), { state: "offline" });
  deepEqual(liveView(parseReading({ state: "idle" }, 0), 0), { state: "idle" });
});

test("formats seconds and long meetings compactly", () => {
  equal(countdown(87), "1:27");
  equal(countdown(60), "1:00");
  equal(countdown(3_601), "1h01");
});

test("marks an event as busy even when a title is present", () => {
  const reading = parseReading({ state: "active", seconds: 12, title: "Design sync" }, 1000);
  deepEqual(liveView(reading, 1000), { state: "active", seconds: 12, label: "BUSY Design sync" });
});
