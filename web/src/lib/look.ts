// The look (docs/plain-look-plan.md › steps 20, 21): <html data-look="plain" data-scheme="light|dark">. Plain is the
// app's only look (Javonie, Dec 16: the party look is gone); data-look stays on <html> because the styles are scoped
// to it. People pick Light, Dark or System (the default, following the phone) in Settings → Appearance, or with the
// sun/moon switch on the feed; ?scheme= in an address does the same.

export type Scheme = "light" | "dark";
/** What the person picked: a fixed scheme, or follow the phone. */
export type SchemePref = Scheme | "system";

export const SCHEME_KEY = "stack-scheme";
/** Sent on window when the scheme changes. */
export const LOOK_EVENT = "stack-look-change";
/** The browser's toolbar colour for each scheme (the page colour). */
export const THEME_COLORS = { light: "#ffffff", dark: "#0f0d13" } as const;

/**
 * Runs in <head> before the first paint, so the page never flashes the other scheme. ?scheme=light|dark wins and is
 * remembered; otherwise the remembered choice; otherwise the phone's setting, followed live while nothing is picked.
 * The browser's theme colour stays the page's (white or black) on every page: Next writes the layout's colour back
 * into the theme-color tag on each navigation, which Safari and other mobile browsers paint behind their toolbars, so
 * a watcher puts the scheme's colour back (Dec 15).
 */
export const LOOK_SCRIPT = `(function(){try{
var q=new URLSearchParams(location.search),s=window.localStorage,d=document.documentElement;
var c=q.get("scheme");
if(c==="light"||c==="dark")s.setItem("${SCHEME_KEY}",c);
var mq=window.matchMedia?window.matchMedia("(prefers-color-scheme: dark)"):null;
var pick=function(){var p=s.getItem("${SCHEME_KEY}");return p==="light"||p==="dark"?p:(mq&&mq.matches?"dark":"light");};
d.setAttribute("data-look","plain");d.setAttribute("data-scheme",pick());
var f=function(){var t=d.getAttribute("data-scheme")==="dark"?"${THEME_COLORS.dark}":"${THEME_COLORS.light}";var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++)if(m[i].getAttribute("content")!==t)m[i].setAttribute("content",t);};
f();document.addEventListener("DOMContentLoaded",f);
if(window.MutationObserver)new MutationObserver(f).observe(document.head||d,{subtree:true,childList:true,attributes:true,attributeFilter:["content"]});
if(mq){var g=function(){var v=pick();if(d.getAttribute("data-scheme")!==v){d.setAttribute("data-scheme",v);f();window.dispatchEvent(new Event("${LOOK_EVENT}"));}};if(mq.addEventListener)mq.addEventListener("change",g);else if(mq.addListener)mq.addListener(g);}
}catch(e){}})();`;

/** The scheme this page is in now. */
export function currentScheme(): Scheme {
  return document.documentElement.dataset.scheme === "dark" ? "dark" : "light";
}

/** What this browser picked in Settings → Appearance ("system" until it picks). */
export function schemePref(): SchemePref {
  try {
    const v = window.localStorage.getItem(SCHEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

/** Sets this browser's scheme ("system" follows the phone), now and on later visits. */
export function setScheme(pref: SchemePref) {
  const d = document.documentElement;
  try {
    if (pref === "system") window.localStorage.removeItem(SCHEME_KEY);
    else window.localStorage.setItem(SCHEME_KEY, pref);
  } catch {}
  const scheme: Scheme = pref !== "system" ? pref : window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  d.dataset.scheme = scheme;
  const color = THEME_COLORS[scheme];
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", color));
  // An address's ?scheme= wins on load, so drop it once the choice is made here, or a reload would undo it.
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("scheme")) {
      url.searchParams.delete("scheme");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
  } catch {}
  window.dispatchEvent(new Event(LOOK_EVENT));
}
