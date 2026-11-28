import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError, errorMessage } from "@/lib/play/play-api";
import { OFFLINE_MESSAGE, friendlyErrorMessage, isNetworkError } from "@/lib/utils/friendly-error";

const FALLBACK = "Couldn't load this stop. Please try again.";

function domException(name: string, message = "The operation was aborted."): Error {
  return new DOMException(message, name) as unknown as Error;
}

describe("isNetworkError", () => {
  it("spots the TypeError each browser throws when fetch can't reach the server", () => {
    for (const message of [
      "Failed to fetch", // Chrome, Edge
      "Load failed", // Safari, iOS webview
      "NetworkError when attempting to fetch resource.", // Firefox
      "Network request failed",
      "fetch failed", // Node / undici
      "The Internet connection appears to be offline.",
      "The network connection was lost.",
    ]) {
      expect(isNetworkError(new TypeError(message)), message).toBe(true);
    }
  });

  it("treats aborted and timed-out requests as network failures", () => {
    expect(isNetworkError(domException("AbortError"))).toBe(true);
    expect(isNetworkError(domException("TimeoutError", "signal timed out"))).toBe(true);
  });

  it("does not mistake a server reply or a code bug for a network failure", () => {
    expect(isNetworkError(new HttpError(500, "Hunt not found"))).toBe(false);
    expect(isNetworkError(new Error("Failed to fetch"))).toBe(false);
    expect(isNetworkError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(false);
    expect(isNetworkError("Failed to fetch")).toBe(false);
    expect(isNetworkError(null)).toBe(false);
  });

  describe("when the browser reports it is offline", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("treats any TypeError as a network failure", () => {
      vi.stubGlobal("navigator", { onLine: false });
      expect(isNetworkError(new TypeError("some odd webview wording"))).toBe(true);
    });
  });
});

describe("errorMessage (play loop)", () => {
  it("never shows the raw 'Failed to fetch' / 'Load failed' text", () => {
    expect(errorMessage(new TypeError("Failed to fetch"), FALLBACK)).toBe(OFFLINE_MESSAGE);
    expect(errorMessage(new TypeError("Load failed"), FALLBACK)).toBe(OFFLINE_MESSAGE);
  });

  it("says the player seems to be offline when a request times out or is aborted", () => {
    expect(errorMessage(domException("AbortError"), FALLBACK)).toBe(OFFLINE_MESSAGE);
    expect(errorMessage(domException("TimeoutError"), FALLBACK)).toBe(OFFLINE_MESSAGE);
    expect(OFFLINE_MESSAGE).toMatch(/offline/i);
    expect(OFFLINE_MESSAGE).toMatch(/try again/i);
  });

  it("keeps a message the API sent on purpose", () => {
    expect(errorMessage(new HttpError(409, "This stop is already complete"), FALLBACK)).toBe(
      "This stop is already complete"
    );
    expect(errorMessage(new HttpError(429, "Slow down: try again in a minute"), FALLBACK)).toBe(
      "Slow down: try again in a minute"
    );
  });

  it("uses the fallback when the server sent no message of its own", () => {
    // safeFetch's placeholders for a reply with no JSON error body.
    expect(errorMessage(new HttpError(502, "HTTP 502"), FALLBACK)).toBe(FALLBACK);
    expect(errorMessage(new HttpError(500, "Request failed"), FALLBACK)).toBe(FALLBACK);
    expect(errorMessage(new HttpError(500, ""), FALLBACK)).toBe(FALLBACK);
  });

  it("keeps a message the app threw on purpose", () => {
    expect(errorMessage(new Error("Pick an answer first"), FALLBACK)).toBe("Pick an answer first");
  });

  it("uses the fallback for runtime errors players should never see", () => {
    expect(errorMessage(new TypeError("Cannot read properties of undefined (reading 'id')"), FALLBACK)).toBe(FALLBACK);
    expect(errorMessage(new SyntaxError("Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON"), FALLBACK)).toBe(
      FALLBACK
    );
    expect(errorMessage(new RangeError("Invalid time value"), FALLBACK)).toBe(FALLBACK);
    expect(errorMessage(new Error(""), FALLBACK)).toBe(FALLBACK);
  });

  it("uses the fallback for anything that is not an Error", () => {
    expect(errorMessage("boom", FALLBACK)).toBe(FALLBACK);
    expect(errorMessage(undefined, FALLBACK)).toBe(FALLBACK);
    expect(errorMessage({ message: "Failed to fetch" }, FALLBACK)).toBe(FALLBACK);
  });

  it("is the shared helper", () => {
    expect(errorMessage).toBe(friendlyErrorMessage);
  });
});
