// The look (docs/plain-look-plan.md › step 20): <html data-look="plain|party" data-scheme="light|dark">.
// Plain is the app's look for everyone (Javonie, Dec 16: "party is going away"). Party is only reachable with ?look=party
// on an address, for the comparison runs, and is never remembered. People pick Light, Dark or System (the default,
// following the phone) in Settings → Appearance, or with the sun/moon switch on the feed; ?scheme= does the same.

export type Look = "party" | "plain";
export type Scheme = "light" | "dark";
/** What the person picked: a fixed scheme, or follow the phone. */
export type SchemePref = Scheme | "system";

export const LOOK_KEY = "stack-look";
export const SCHEME_KEY = "stack-scheme";
/** Sent on window when the look or scheme changes. */
export const LOOK_EVENT = "stack-look-change";
/** The browser's toolbar colour for each look (the page colour). */
export const THEME_COLORS = { party: "#fcf9ea", plain: "#ffffff", dark: "#0f0d13" } as const;

/**
 * Runs in <head> before the first paint, so the page never flashes the other look. ?look=party shows party for that
 * page only; otherwise plain. ?scheme=light|dark wins and is remembered; otherwise the remembered choice; otherwise the
 * phone's setting, followed live while nothing is picked.
 * In the plain look the browser's theme colour stays the page's (white or black) on every page: Next writes the
 * layout's colour (or a Stack's colour) back into the theme-color tag on each navigation, which Safari and other
 * mobile browsers paint behind their toolbars, so a watcher puts the look's colour back (Dec 15).
 */
export const LOOK_SCRIPT = `(function(){try{
var q=new URLSearchParams(location.search),s=window.localStorage,d=document.documentElement;
var l=q.get("look")==="party"?"party":"plain",c=q.get("scheme");
if(c==="light"||c==="dark")s.setItem("${SCHEME_KEY}",c);
var mq=window.matchMedia?window.matchMedia("(prefers-color-scheme: dark)"):null;
var pick=function(){var p=s.getItem("${SCHEME_KEY}");return p==="light"||p==="dark"?p:(mq&&mq.matches?"dark":"light");};
d.setAttribute("data-look",l);d.setAttribute("data-scheme",pick());
var f=function(){if(d.getAttribute("data-look")!=="plain")return;var t=d.getAttribute("data-scheme")==="dark"?"${THEME_COLORS.dark}":"${THEME_COLORS.plain}";var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++)if(m[i].getAttribute("content")!==t)m[i].setAttribute("content",t);};
f();document.addEventListener("DOMContentLoaded",f);
if(window.MutationObserver)new MutationObserver(f).observe(document.head||d,{subtree:true,childList:true,attributes:true,attributeFilter:["content"]});
if(mq){var g=function(){var v=pick();if(d.getAttribute("data-scheme")!==v){d.setAttribute("data-scheme",v);f();window.dispatchEvent(new Event("${LOOK_EVENT}"));}};if(mq.addEventListener)mq.addEventListener("change",g);else if(mq.addListener)mq.addListener(g);}
}catch(e){}})();`;

/** The look and scheme this page is in now. */
export function currentLook(): { look: Look; scheme: Scheme } {
  const d = document.documentElement;
  return { look: d.dataset.look === "plain" ? "plain" : "party", scheme: d.dataset.scheme === "dark" ? "dark" : "light" };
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

/** Sets this browser's scheme ("system" follows the phone), now and on later visits. Plain is the only look. */
export function setScheme(pref: SchemePref) {
  const d = document.documentElement;
  try {
    window.localStorage.removeItem(LOOK_KEY); // left over from the look preview days
    if (pref === "system") window.localStorage.removeItem(SCHEME_KEY);
    else window.localStorage.setItem(SCHEME_KEY, pref);
  } catch {}
  const scheme: Scheme = pref !== "system" ? pref : window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  d.dataset.look = "plain";
  d.dataset.scheme = scheme;
  const color = scheme === "dark" ? THEME_COLORS.dark : THEME_COLORS.plain;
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
