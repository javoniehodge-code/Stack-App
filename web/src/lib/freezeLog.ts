// A hidden recorder for the editor freeze on iPhone (Jan 1 2027, thread "Stop editor freezing when typing fast").
// While the editor is open it keeps its last steps on the phone (keys, typing, keyboard and view changes, saves, and a
// heartbeat every half second), never the words typed: only which field and how long its text is. Leaving the page
// normally marks the record closed. A page that froze can't do that, so the next time the editor opens an unclosed
// record is sent to /api/freeze-log, which writes it to the server's log for Claude to read. Nothing shows on screen.
// Remove once the freeze is found and fixed.

const KEY = "tundra-freeze-log";
const MAX = 80;

type Entry = [number, string, string?];
type Log = { id: string; start: number; closed: boolean; beat: number; ua: string; path: string; e: Entry[] };

let log: Log | null = null;
let t0 = 0;

function write() {
  if (!log) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {}
}

/** One step: what happened, and a short detail. */
export function freezeNote(kind: string, detail?: string) {
  if (!log) return;
  log.e.push(detail === undefined ? [Math.round(performance.now() - t0), kind] : [Math.round(performance.now() - t0), kind, detail.slice(0, 80)]);
  if (log.e.length > MAX) log.e.splice(0, log.e.length - MAX);
  write();
}

const fieldOf = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el || !("getAttribute" in el)) return "?";
  const v = (el as HTMLTextAreaElement).value;
  return `${el.getAttribute("aria-label") ?? el.tagName}${typeof v === "string" ? ` len${v.length}` : ""}`;
};

/** Starts recording for this editor visit (sending any earlier record left unclosed); returns the stop function. */
export function startFreezeLog(): () => void {
  if (typeof window === "undefined") return () => {};
  try {
    const old = localStorage.getItem(KEY);
    if (old) {
      const prev = JSON.parse(old) as Log;
      if (!prev.closed) {
        void fetch("/api/freeze-log", { method: "POST", headers: { "content-type": "application/json" }, body: old, keepalive: true }).catch(() => {});
        console.info("freeze-log: sent an unclosed editor record", prev.id);
      }
    }
  } catch {}
  t0 = performance.now();
  log = { id: Math.random().toString(36).slice(2, 10), start: Date.now(), closed: false, beat: 0, ua: navigator.userAgent, path: location.pathname, e: [] };
  const vv = window.visualViewport;
  freezeNote("open", `${innerWidth}x${innerHeight} vv${Math.round(vv?.height ?? 0)}`);

  // Each event when it starts ("k"…), and once its handlers are done ("/k"): an event with no end is where it hung.
  const on = (name: string, tag: string, detail: (e: Event) => string) => {
    const f = (e: Event) => {
      freezeNote(tag, detail(e));
      setTimeout(() => freezeNote("/" + tag), 0);
    };
    document.addEventListener(name, f, true);
    return () => document.removeEventListener(name, f, true);
  };
  const key = (e: Event) => {
    const k = e as KeyboardEvent;
    return `${k.key.length === 1 ? "char" : k.key} ${k.keyCode}${k.isComposing ? " comp" : ""} ${fieldOf(k.target)}`;
  };
  const input = (e: Event) => {
    const i = e as InputEvent;
    return `${i.inputType}${i.isComposing ? " comp" : ""} d${i.data?.length ?? "-"} ${fieldOf(i.target)}`;
  };
  const offs = [
    on("keydown", "k", key),
    on("beforeinput", "b", input),
    on("input", "i", input),
    on("compositionstart", "cs", (e) => fieldOf(e.target)),
    on("compositionend", "ce", (e) => fieldOf(e.target)),
    on("focusin", "f", (e) => fieldOf(e.target)),
    on("focusout", "fo", (e) => fieldOf(e.target)),
    on("pointerdown", "p", (e) => fieldOf(e.target)),
  ];
  let lastVv = "";
  const view = () => {
    const s = `vv${Math.round(vv?.height ?? 0)} top${Math.round(vv?.offsetTop ?? 0)} y${Math.round(scrollY)}`;
    if (s !== lastVv) freezeNote("v", (lastVv = s));
  };
  vv?.addEventListener("resize", view);
  vv?.addEventListener("scroll", view);
  // The heartbeat: how long since the last one (a long gap is a stall), without filling the record.
  let last = performance.now();
  const beat = setInterval(() => {
    const now = performance.now();
    if (log) log.beat = Math.round(now - t0);
    if (now - last > 1500) freezeNote("gap", `${Math.round(now - last)}ms`);
    else write();
    last = now;
  }, 500);
  const close = () => {
    if (!log) return;
    log.closed = true;
    write();
  };
  const reopen = () => {
    if (log && document.visibilityState === "visible") {
      log.closed = false;
      freezeNote("back");
    }
  };
  const hidden = () => (document.visibilityState === "hidden" ? close() : reopen());
  window.addEventListener("pagehide", close);
  document.addEventListener("visibilitychange", hidden);
  return () => {
    offs.forEach((off) => off());
    vv?.removeEventListener("resize", view);
    vv?.removeEventListener("scroll", view);
    clearInterval(beat);
    window.removeEventListener("pagehide", close);
    document.removeEventListener("visibilitychange", hidden);
    close();
    log = null;
  };
}
