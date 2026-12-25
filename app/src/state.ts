type ActiveState = "upcoming" | "active";

export type Reading =
  | { state: "idle" }
  | { state: ActiveState; deadline: number; title: string };

export type View =
  | { state: "idle" | "offline" | "connecting" }
  | { state: ActiveState; seconds: number; label: string };

type Settings =
  | { mode: "offline" | "demo" }
  | { mode: "live"; endpoint: string; token: string };

export function readSettings(values: Record<string, unknown> | null): Settings {
  if (!values) return { mode: "offline" };
  const { endpoint, token } = values;
  if ((endpoint === "" || endpoint === undefined) && (token === "" || token === undefined)) {
    return { mode: "demo" };
  }
  if (typeof endpoint !== "string" || typeof token !== "string") return { mode: "offline" };
  const clean = endpoint.trim();
  const key = token.trim();
  const match = /^http:\/\/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::([1-9]\d{0,4}))?\/v1\/calendar$/.exec(clean);
  if (!match || !/^[A-Za-z0-9_-]{1,128}$/.test(key)) return { mode: "offline" };
  const [, first, second, third, fourth, port] = match;
  if ([first, second, third, fourth].some((octet) => String(+octet) !== octet || +octet > 255)
      || (port && +port > 65535)) return { mode: "offline" };
  if (first !== "10" && first !== "127" && !(first === "192" && second === "168")
      && !(first === "172" && +second >= 16 && +second <= 31)) return { mode: "offline" };
  return { mode: "live", endpoint: clean, token: key };
}

export function parseReading(input: unknown, now: number): Reading | null {
  if (!input || typeof input !== "object") return null;
  const { state, seconds, title } = input as Record<string, unknown>;
  if (state === "idle") return { state };
  if (state !== "upcoming" && state !== "active") return null;
  if (typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < 1 || seconds > 86_400) {
    return null;
  }
  return {
    state,
    deadline: now + seconds * 1000,
    title: typeof title === "string" ? title.replace(/[^ -~]/g, "").slice(0, 40) : "",
  };
}

export function liveView(reading: Reading | null, now: number): View {
  if (!reading) return { state: "offline" };
  if (reading.state === "idle") return { state: "idle" };
  if (now >= reading.deadline) return { state: "connecting" };
  const phase = reading.state === "upcoming" ? "NEXT" : "BUSY";
  return {
    state: reading.state,
    seconds: Math.ceil((reading.deadline - now) / 1000),
    label: reading.title ? `${phase} ${reading.title}` : phase,
  };
}

export function demoView(started: number, now: number): View {
  const elapsed = Math.floor(Math.max(0, now - started) / 1000) % 207;
  if (elapsed < 87) return { state: "upcoming", seconds: 87 - elapsed, label: "DEMO NEXT" };
  return { state: "active", seconds: 207 - elapsed, label: "DEMO BUSY" };
}

export function countdown(seconds: number): string {
  if (seconds >= 3600) {
    const minutes = Math.ceil(seconds / 60);
    return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
  }
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
