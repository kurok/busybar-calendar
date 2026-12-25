import { device } from "@shared/device";
import { generateXpm2, render, stack, textWidth, type Node } from "@busy-app/busy-lib";
import manifest from "./appmeta/manifest.json";
import { countdown, demoView, liveView, parseReading, readSettings, type Reading, type View } from "./state";

const APP = manifest.id;
const WHITE = "#F5FAFFFF";
const CYAN = "#5DDEEAFF";
const CORAL = "#FF7F76FF";
const MUTED = "#B2C6D5FF";
const POLL_MS = 5000;
const RETRY_MS = 15_000;
const CALENDAR_GRID = [
  "...l.....l...",
  "...l.....l...",
  ".llhlllllhll.",
  ".lllllllllll.",
  ".bbbbbbbbbbb.",
  ".b.........b.",
  ".b..bb.bb..b.",
  ".b.........b.",
  ".b..bb.bb..b.",
  ".b.........b.",
  ".bbbbbbbbbbb.",
  ".............",
];

function calendarIcon(warm: boolean): string {
  const [light, base] = warm ? ["#FFAA9C", "#FF7F76"] : ["#AAF6F1", "#5DDEEA"];
  return generateXpm2({
    palette: { ".": "none", "l": light, "b": base, "h": "#FFFFFF" },
    grid: CALENDAR_GRID,
  });
}

function clipCaption(caption: string): string {
  if (textWidth(caption, "tiny") <= 52) return caption;
  let clipped = caption;
  while (textWidth(clipped + "...", "tiny") > 52) clipped = clipped.slice(0, -1);
  return clipped.trimEnd() + "...";
}

function frame(view: View): Node {
  let caption: string;
  let value: string;
  switch (view.state) {
    case "upcoming":
    case "active":
      caption = view.label;
      value = countdown(view.seconds);
      break;
    case "offline":
      caption = "CHECK LINK";
      value = "Offline";
      break;
    case "connecting":
      caption = "CALENDAR";
      value = "Linking";
      break;
    case "idle":
      caption = "CALENDAR";
      value = "Free";
      break;
  }
  const warm = view.state === "active" || view.state === "offline";
  const accent = warm ? CORAL : CYAN;
  return stack({ width: 72, height: 16 }, [
    { type: "xpmbitmap", id: "calendar", width: 13, height: 12, dx: 1, dy: 2, data: calendarIcon(warm) },
    { type: "text", id: "caption", dx: 17, dy: 0, text: clipCaption(caption), font: "tiny",
      color: view.state === "idle" || view.state === "connecting" ? MUTED : accent },
    { type: "text", id: "value", dx: 17, dy: 6, text: value, font: "bold", color: WHITE },
  ]);
}

function main(): void {
  const started = Date.now();
  let settings: ReturnType<typeof readSettings> | undefined;
  let reading: Reading | null = null;
  let stopped = false;
  let drawing = false;
  let polling = false;
  let nextPoll = 0;
  let drawn = "";
  let received = false;

  async function draw(view: View): Promise<void> {
    const key = JSON.stringify(view);
    if (stopped || drawing || key === drawn) return;
    drawing = true;
    try {
      await device.DisplayDraw({ application_name: APP, priority: 50, elements: render(frame(view)) });
      drawn = key;
    } catch {
      if (!stopped && drawn !== "error") {
        console.error(`${APP}: display request failed`);
        drawn = "error";
      }
    } finally {
      drawing = false;
    }
  }

  async function poll(endpoint: string, token: string): Promise<void> {
    polling = true;
    try {
      const response = await fetch(endpoint, {
        headers: { "X-Busy-Calendar-Token": token },
        redirect: "error",
      });
      reading = response.ok ? parseReading(await response.json(), Date.now()) : null;
    } catch {
      reading = null;
    } finally {
      polling = false;
      received = true;
      nextPoll = Date.now() + (reading ? POLL_MS : RETRY_MS);
      if (!stopped) tick();
    }
  }

  function tick(): void {
    if (stopped) return;
    const now = Date.now();
    if (!settings) {
      void draw({ state: "connecting" });
    } else if (settings.mode === "demo") {
      void draw(demoView(started, now));
    } else if (settings.mode === "live") {
      const expired = reading && reading.state !== "idle" && now >= reading.deadline;
      if (!polling && (expired || now >= nextPoll)) {
        nextPoll = now + POLL_MS;
        void poll(settings.endpoint, settings.token);
      }
      if (polling && now >= nextPoll) {
        void draw({ state: "offline" });
      } else {
        void draw(!received ? { state: "connecting" } : liveView(reading, now));
      }
    } else {
      void draw({ state: "offline" });
    }
  }

  const timer = setInterval(tick, 1000);
  const unbind = listen("input", (event) => {
    if (stopped || event.key !== "back" || event.action !== "short") return;
    stopped = true;
    clearInterval(timer);
    setTimeout(unbind, 0);
  });

  void device.AppsSettingsGet({ app_id: APP }).then(
    (result) => {
      settings = readSettings(result.values);
      tick();
    },
    () => {
      settings = { mode: "offline" };
      tick();
    },
  );
}

main();
