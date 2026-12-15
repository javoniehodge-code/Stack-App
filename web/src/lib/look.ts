// The look switch (docs/plain-look-plan.md › Phase 1): <html data-look="party|plain" data-scheme="light|dark">.
// Party stays the default for everyone until the flip. The owner turns plain on for one browser with ?look=plain (and
// ?scheme=dark) on any address, or with the hidden rows at the bottom of Settings; the choice is kept in this browser.

export type Look = "party" | "plain";
export type Scheme = "light" | "dark";

export const LOOK_KEY = "stack-look";
export const SCHEME_KEY = "stack-scheme";
/** Sent on window when setLook changes the look. */
export const LOOK_EVENT = "stack-look-change";
/** The browser's toolbar colour for each look (the page colour). */
export const THEME_COLORS = { party: "#fcf9ea", plain: "#ffffff", dark: "#0f0d13" } as const;

/**
 * Runs in <head> before the first paint, so the page never flashes the other look. An address's ?look= / ?scheme= wins
 * and is remembered; otherwise the remembered choice; otherwise party and light.
 * In the plain look the browser's theme colour stays the page's (white or black) on every page: Next writes the
 * layout's party cream (or a Stack's colour) back into the theme-color tag on each navigation, which Safari and other
 * mobile browsers paint behind their toolbars, so a watcher puts the look's colour back (Dec 15).
 */
export const LOOK_SCRIPT = `(function(){try{
var q=new URLSearchParams(location.search),s=window.localStorage,d=document.documentElement;
var l=q.get("look"),c=q.get("scheme");
if(l==="party"||l==="plain")s.setItem("${LOOK_KEY}",l);else l=s.getItem("${LOOK_KEY}");
if(c==="light"||c==="dark")s.setItem("${SCHEME_KEY}",c);else c=s.getItem("${SCHEME_KEY}");
if(l!=="plain")l="party";if(c!=="dark")c="light";
d.setAttribute("data-look",l);d.setAttribute("data-scheme",c);
var f=function(){if(d.getAttribute("data-look")!=="plain")return;var t=d.getAttribute("data-scheme")==="dark"?"${THEME_COLORS.dark}":"${THEME_COLORS.plain}";var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++)if(m[i].getAttribute("content")!==t)m[i].setAttribute("content",t);};
f();document.addEventListener("DOMContentLoaded",f);
if(window.MutationObserver)new MutationObserver(f).observe(document.head||d,{subtree:true,childList:true,attributes:true,attributeFilter:["content"]});
}catch(e){}})();`;

/** The look and scheme this page is in now. */
export function currentLook(): { look: Look; scheme: Scheme } {
  const d = document.documentElement;
  return { look: d.dataset.look === "plain" ? "plain" : "party", scheme: d.dataset.scheme === "dark" ? "dark" : "light" };
}

/** Whether this browser has ever chosen a look (the Settings rows stay hidden until it has). */
export function lookWasChosen() {
  try {
    return window.localStorage.getItem(LOOK_KEY) !== null;
  } catch {
    return false;
  }
}

/** Switches this browser to a look and scheme, now and on later visits. */
export function setLook(look: Look, scheme: Scheme) {
  try {
    window.localStorage.setItem(LOOK_KEY, look);
    window.localStorage.setItem(SCHEME_KEY, scheme);
  } catch {}
  const d = document.documentElement;
  d.dataset.look = look;
  d.dataset.scheme = scheme;
  const color = look === "plain" ? (scheme === "dark" ? THEME_COLORS.dark : THEME_COLORS.plain) : THEME_COLORS.party;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", color));
  // An address's ?look= / ?scheme= wins on load, so drop them once the choice is made here, or a reload would undo it.
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("look") || url.searchParams.has("scheme")) {
      url.searchParams.delete("look");
      url.searchParams.delete("scheme");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
  } catch {}
  window.dispatchEvent(new Event(LOOK_EVENT));
}
