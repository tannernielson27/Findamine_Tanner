/**
 * Turn a caught error into text a player can read.
 *
 * A failed fetch() rejects with a TypeError whose message is the browser's own
 * wording ("Failed to fetch", "Load failed", ...). That text means nothing to
 * a player, so network failures, aborts and timeouts get one friendly line
 * instead. Messages the server sent on purpose (an HttpError carrying the
 * API's `error` field) and messages the app threw on purpose are kept.
 */

export const OFFLINE_MESSAGE = "You seem to be offline. Check your connection and try again.";

/** Browser and runtime wordings for "fetch could not reach the server". */
const NETWORK_FAILURE_TEXT =
  /failed to fetch|load failed|networkerror|network request failed|fetch failed|network connection was lost|internet connection appears to be offline/i;

/** safeFetch's stand-ins when a reply carried no error message of its own. */
const PLACEHOLDER_SERVER_TEXT = /^(?:HTTP \d{3}|Request failed)$/;

/** Built-in runtime errors: their messages describe a bug, not anything the player did. */
const RUNTIME_ERROR_NAMES = new Set(["TypeError", "SyntaxError", "RangeError", "ReferenceError", "URIError", "EvalError"]);

function errorName(err: unknown): string | null {
  if (err instanceof Error) return err.name;
  // DOMException is not an Error subclass in every runtime.
  if (typeof DOMException !== "undefined" && err instanceof DOMException) return err.name;
  return null;
}

function browserSaysOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** True for a request that never got a reply: no network, aborted, or timed out. */
export function isNetworkError(err: unknown): boolean {
  const name = errorName(err);
  if (name === "AbortError" || name === "TimeoutError") return true;
  if (!(err instanceof TypeError)) return false;
  return browserSaysOffline() || NETWORK_FAILURE_TEXT.test(err.message);
}

/**
 * The message to show for `err`: the friendly offline line for a network
 * failure, the server's or app's own message when it sent one on purpose,
 * otherwise `fallback`.
 */
export function friendlyErrorMessage(err: unknown, fallback: string): string {
  if (isNetworkError(err)) return OFFLINE_MESSAGE;
  if (!(err instanceof Error)) return fallback;
  const message = err.message.trim();
  if (!message || PLACEHOLDER_SERVER_TEXT.test(message)) return fallback;
  if (RUNTIME_ERROR_NAMES.has(err.name)) return fallback;
  return message;
}
