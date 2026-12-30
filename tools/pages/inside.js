// Stands first in both online pages, `first.html` and page.html: `online.ts` puts it there. Whoever taps a link in X, Instagram
// or the like gets the page in that app's own window, and there it can never have shared memory. So this says it at once and
// shows the way out, before anything of the game is asked for.
//
// What decides is what the window lacks, never how long something takes, so a slow line can't bring this up:
// - Android: a WebView. Chromium switches the header that shared memory needs off in all of them (`kCrossOriginOpenerPolicy` in
//   aw_field_trials.cc), so our service worker can't bring it either.
// - iPhone and iPad: no service worker. WebKit has none in an app that isn't a browser (WebPage.cpp asks for the entitlement).
//   A browser without one, such as an old private window, still says "Safari/" and gets the loading screen's words.
// The app's name only picks the words.
(() => {
  const BUILD = "", REPORTS = "https://wildshard-engine2-reports.wildshard.workers.dev/", TOLD = "inside-told";
  const ua = navigator.userAgent, android = /Android/.test(ua);
  const apps = [[/\bTwitter/, "X"], [/\bInstagram/, "Instagram"], [/Messenger/, "Messenger"], [/\bFB(AN|AV|_IAB)\b/, "Facebook"], [/musical_ly|Bytedance|TikTok|\btrill_/i, "TikTok"], [/\bReddit/, "Reddit"], [/\bDiscord/, "Discord"]];
  const named = apps.find(([sign]) => sign.test(ua));
  const webview = android && (!!named || /; wv\)/.test(ua) || !!navigator.userAgentData?.brands?.some((b) => b.brand === "Android WebView"));
  const without = !android && /AppleWebKit\//.test(ua) && isSecureContext && !navigator.serviceWorker && !navigator.standalone && (!!named || !/Safari\//.test(ua));
  if (window.crossOriginIsolated || !(webview || without)) return;

  // All that follows in the page is only text now, and nothing in it begins. The page still ends its loading like any other.
  window.insideAnApp = true;
  document.write("<body><main></main><plaintext hidden>");
  const app = named?.[1], device = /iPhone|iPod/.test(ua) ? "iPhone" : /iPad/.test(ua) || navigator.maxTouchPoints > 1 ? "iPad" : "Mac", link = location.href, browser = android ? "Chrome" : device === "Mac" ? "your browser" : "Safari";
  const make = (tag, text = "", className = "") => Object.assign(document.createElement(tag), { textContent: text, className });
  const box = document.querySelector("main"), said = make("p", "", "said");
  document.title ||= "Wildshard Engine 2";
  if (!document.querySelector("meta[name=viewport]")) document.head.append(Object.assign(make("meta"), { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" }));
  document.head.append(make("style", `
    html { height: 100%; background: #0d1a26; color: #e6f2f8; font: 18px/1.5 system-ui, sans-serif; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
    body { min-height: 100%; margin: 0; display: grid; align-content: center; justify-items: center; box-sizing: border-box; overflow: auto;
      padding: max(24px, env(safe-area-inset-top)) max(24px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom)) max(24px, env(safe-area-inset-left)); }
    main { width: 100%; max-width: 420px; }
    h1 { margin: 0 0 8px; font-size: 30px; line-height: 1.2; color: #ffcd73; text-wrap: balance; }
    p { margin: 0 0 24px; text-wrap: balance; }
    button { display: block; box-sizing: border-box; width: 100%; min-height: 60px; margin: 0 0 14px; padding: 15px 20px; border: 2px solid #8fe3ff; border-radius: 8px; background: none; color: #8fe3ff;
      font: 600 20px/26px system-ui, sans-serif; text-align: center; cursor: pointer; }
    .first { background: #8fe3ff; color: #06131d; }
    :focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
    .said { min-height: 3em; margin: 0; color: #8fe3ff; }
    .said code { display: block; margin-top: 8px; font: 15px/1.5 ui-monospace, monospace; overflow-wrap: anywhere; -webkit-user-select: all; user-select: all; }`));
  box.append(make("h1", app ? `You're inside the ${app} app` : "You're inside an app"), make("p", `This game doesn't run in here. Open it in ${browser}.`));

  /** Copies the whole address. Where the app forbids that, the link stands there and is marked. */
  async function copy() {
    let done = !!await navigator.clipboard?.writeText(link).then(() => true, () => false);
    if (!done) {
      const field = Object.assign(make("textarea"), { value: link, readOnly: true });
      field.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
      document.body.append(field);
      field.focus();
      field.setSelectionRange(0, link.length);
      try { done = document.execCommand("copy"); } catch { /* then by hand */ }
      field.remove();
    }
    said.textContent = done ? `Copied. Now open ${browser} and paste it into the address bar.` : "This app doesn't let us copy. Hold the link to copy it:";
    if (!done) getSelection().selectAllChildren(said.appendChild(make("code", link)));
  }
  const button = make("button", "Copy the link", android ? "" : "first");
  button.type = "button";
  button.addEventListener("click", copy);
  if (android) {
    // By a hidden frame, never by the page's own address: where the app doesn't know such links, the WebView puts an error in place of
    // whatever asked, and with the page the button for copying would go too. Android takes all before the last "#" for the
    // address, so ours keeps its own. Tested, in Chrome on a computer: the link, and that the screen stays as it is. Only read, as
    // there was no phone: that a WebView asks its app about a frame's address too (Android's words on `shouldOverrideUrlLoading`:
    // "may be called for subframes and with non-HTTP(S) schemes"). Which apps then open Chrome, nobody has seen yet.
    let frame = null;
    const open = make("button", "Open in Chrome", "first");
    open.type = "button";
    open.addEventListener("click", () => {
      frame?.remove();
      frame = Object.assign(make("iframe"), { hidden: true, src: `intent:${link.slice(location.protocol.length)}#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;end` });
      document.body.append(frame);
    });
    box.append(open);
  }
  const way = android ? "Or tap the three dots, then “Open in Chrome”." : device === "Mac" ? "Then paste it into your browser." : "Or tap the share or menu button of this window, then “Open in Safari”.";
  said.setAttribute("role", "status");
  box.append(button, make("p", way), said);

  // One report for a visit, so that we can count them: the app, the system and what is lacking. Nothing of the phone's model, nor
  // what others hung on the address.
  try {
    if (sessionStorage.getItem(TOLD)) return;
    sessionStorage.setItem(TOLD, "1");
  } catch { /* no storage: then each load counts */ }
  if (["127.0.0.1", "localhost"].includes(location.hostname)) return;
  const version = (sign) => sign.exec(ua)?.[1].replaceAll("_", ".") ?? "unknown";
  fetch(`${REPORTS}?kind=inside-an-app`, { method: "POST", keepalive: true, headers: { "content-type": "text/plain" }, body: [`inside   ${app ?? "an app"}`, `build    ${BUILD}`,
    `system   ${android ? `Android ${version(/Android ([\d.]+)/)}, WebView ${version(/Chrome\/([\d.]+)/)}` : `${device}, system ${version(/OS (?:X )?([\d_]+)/)}, WebKit ${version(/AppleWebKit\/([\d.]+)/)}`}`,
    `lacks    ${webview ? "shared memory: a WebView never gives it" : "service workers, and so shared memory"}`, `address  ${location.origin}${location.pathname}`, `window   ${innerWidth} x ${innerHeight}`].join("\n") }).catch(() => {});
})();
