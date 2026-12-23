// The game as an installed app (PWA): the service worker that keeps it
// playable offline (tools/pwa/sw.js), new versions, and the browser's
// install offer.
//
// A new version downloads in the background and waits. It is switched to at
// the next start of the game, or from the menu ("Update"), never in the
// middle of a game.

/** Chrome's install offer (not in the DOM typings). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

let installOffer: InstallPromptEvent | null = null;
let waiting: ServiceWorker | null = null;

/**
 * Inside the Android app (android/), which serves the game's files from the
 * APK at this address. It has them all already, and updates come as a new
 * APK: no service worker, no install offer, no fullscreen button.
 */
export const packaged = location.hostname === 'appassets.androidplatform.net';

/** Where the game lives on the web: links shared from the Android app lead there. */
export const PUBLIC_SITE = 'https://serge-sotnyk.github.io/smalta/';

/** A television: the Android app says so in the address; browsers on TVs, in their name. */
export const television =
  new URLSearchParams(location.search).get('tv') === '1' || /\b(TV|BRAVIA|AFT\w+|SMART-TV|SmartTV|Web0S|Tizen.+TV)\b/i.test(navigator.userAgent);

/** Start the service worker (built site only); `onChange` hears of a new version or an install offer. */
export function startApp(onChange: () => void): void {
  if (packaged) return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep the offer for the menu instead of the browser's own banner
    installOffer = e as InstallPromptEvent;
    onChange();
  });
  window.addEventListener('appinstalled', () => {
    installOffer = null;
    onChange();
  });
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // The new version may have been switched to from another tab: nothing is waiting any more.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!waiting) return;
    waiting = null;
    onChange();
  });

  void navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) {
        // Downloaded during an earlier visit: switch now, while the game is only starting.
        waiting = reg.waiting;
        applyUpdate();
        return;
      }
      reg.addEventListener('updatefound', () => {
        const next = reg.installing;
        next?.addEventListener('statechange', () => {
          if (next.state === 'installed' && navigator.serviceWorker.controller) {
            waiting = next;
            onChange();
          }
        });
      });
      // An installed app is often resumed rather than reloaded: look for a new version then too.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void reg.update().catch(() => undefined);
      });
    })
    .catch(() => undefined); // no service worker (private mode): the game just needs the network
}

export const canInstall = (): boolean => installOffer !== null;

export async function install(): Promise<void> {
  const offer = installOffer;
  if (!offer) return;
  installOffer = null; // an offer can be shown once
  await offer.prompt();
}

export const updateReady = (): boolean => waiting !== null;

/** Switch to the downloaded version: the page reloads with it. */
export function applyUpdate(): void {
  if (!waiting) return;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    location.reload();
  });
  waiting.postMessage('update');
}

// Fullscreen on request. Browsers allow it only in response to a click, tap
// or key press; iPhone Safari has no such API for pages, so the button is
// hidden there. The orientation is left alone: the game plays in both.

export const fullscreenAvailable = (): boolean =>
  !packaged && document.fullscreenEnabled === true && !(matchMedia('(display-mode: fullscreen)').matches && document.fullscreenElement === null);

export async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    // refused by the browser
  }
}
