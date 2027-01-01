import { always, extract } from "@antithesishq/bombadil";
import { actions } from "@antithesishq/bombadil/browser";
import type { State } from "@antithesishq/bombadil/browser";

import { defaultActions } from "@antithesishq/bombadil/browser/defaults";

// Bombadil's default properties (uncaught exceptions, console errors, etc.).
export * from "@antithesishq/bombadil/browser/defaults/properties";

/**
 * Controls that Bombadil must never click, matched against the visible text and the
 * accessible name. Add each control that ends the session, or that sends something to a
 * person or an outside service.
 */
const BLOCKED_CONTROLS = /log ?out|sign ?out|report (a )?bug|bug report|send feedback|invite|pay now/i;

/** Whether the app has rendered a control. False on a splash screen or a blank page. */
const hasAppControl = extract((state: State) =>
  Array.from(
    state.document.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [role="menuitem"], [role="tab"]')
  ).some((element) => element.getClientRects().length > 0)
).named("hasAppControl");

/**
 * Bombadil's default actions (clicks, typing, scrolling, back nav), less the blocked controls
 * and the viewport changes, which would override `--width` and `--height`.
 *
 * Back, forward and reload need a rendered app. On a page that is still loading they start the
 * load again, and the run then never gets past the splash screen.
 */
export const safeActions = defaultActions.filter((action) => {
  if (typeof action !== "object") return action === "Wait" || hasAppControl.current;
  if ("SetViewport" in action) return false;
  if (!("Click" in action)) return true;
  const { textContent, accessibleName } = action.Click.fingerprint;
  return !BLOCKED_CONTROLS.test(`${textContent ?? ""} ${accessibleName ?? ""}`);
});

/**
 * Lightweight DOM state signature extracted on every Bombadil state transition.
 *
 * Used by `scripts/slice-bombadil-trace.ts` to collapse hundreds of raw trace steps
 * into 1 representative screenshot per unique logical UI state—and passed alongside
 * each screenshot to the vision judge to catch DOM-to-Visual contradictions.
 *
 * Customize the fields below based on your Phase 2 Visual Contract.
 *
 * Do not `export` this cell: Bombadil treats every export as an action generator
 * or property and rejects extractor cells. `.named()` sets the key the snapshot is
 * recorded under in the trace.
 *
 * `extract` comes from the root package with an explicit `State` parameter because
 * the browser driver's `extract` is typed as a plain `Cell`, which hides `.named()`
 * even though it exists at runtime (Bombadil 0.9). `always` is only exported from
 * the root package.
 */
const uiState = extract((state: State) => {
  const doc = state.document;
  const win = state.window;

  // Hidden dialogs, alerts and spinners usually stay in the DOM. Only count rendered ones,
  // or every state reports them as open.
  const firstShown = (selector: string) =>
    Array.from(doc.querySelectorAll(selector)).find(
      (element) => !element.closest("[hidden]") && element.getClientRects().length > 0
    ) ?? null;

  // Mask digits so "Order placed for $96.00" and "$12.00" are one state, not two.
  const maskDigits = (text: string | null | undefined) =>
    text?.trim().replace(/\d+/g, "#").slice(0, 60) ?? null;

  const pathname = win.location.pathname;
  const activeDialog = firstShown('[role="dialog"], [aria-modal="true"]');
  const alertElement = firstShown('[role="alert"]');
  const loadingElement = firstShown('[aria-busy="true"], [data-loading="true"]');

  // Bucket list counts so 11 vs 12 items don't create redundant VLM frames
  const listItemCount = doc.querySelectorAll('[role="listitem"], li').length;
  const listBucket =
    listItemCount === 0 ? "empty" : listItemCount <= 3 ? "few" : "many";

  // Coarse deterministic geometry signal captured right in the DOM snapshot
  const hasHorizontalOverflow = doc.documentElement.scrollWidth > win.innerWidth + 1;

  return {
    pathname,
    hasDialog: Boolean(activeDialog),
    dialogTitle:
      activeDialog?.getAttribute("aria-label") ??
      activeDialog?.querySelector("h1, h2, h3")?.textContent?.trim().slice(0, 40) ??
      null,
    hasAlert: Boolean(alertElement),
    alertText: maskDigits(alertElement?.textContent),
    isLoading: Boolean(loadingElement),
    listBucket,
    hasHorizontalOverflow,
  };
}).named("uiState");

/**
 * Keep waiting while the app loads. Bombadil's own `waitOnce` waits one time only, and then
 * the run stops with "no actions available" if the page is still blank.
 */
export const waitForApp = actions(() => (hasAppControl.current ? [] : ["Wait"]));

/**
 * Example deterministic layout invariant checked on every transition.
 * Remove or scope this if horizontal scrolling is intentional on the target route.
 */
export const noHorizontalOverflow = always(
  () => !uiState.current.hasHorizontalOverflow
);
