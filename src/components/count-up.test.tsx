// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CountUp } from "./count-up";

const observe = vi.fn();
const disconnect = vi.fn();
let intersect: (isIntersecting: boolean) => void;
let observerOptions: IntersectionObserverInit | undefined;
let frames: Map<number, FrameRequestCallback>;

function stubMotionPreference(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query === "(prefers-reduced-motion: reduce)",
  }));
}

function stubIntersectionObserver() {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        callback: (entries: { isIntersecting: boolean }[]) => void,
        options?: IntersectionObserverInit,
      ) {
        intersect = (isIntersecting) => callback([{ isIntersecting }]);
        observerOptions = options;
      }
      observe = observe;
      disconnect = disconnect;
    },
  );
}

function stubAnimationFrames() {
  let nextId = 0;
  frames = new Map();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++nextId, callback);
    return nextId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
}

function runFrame(now: number) {
  const pending = [...frames.values()];
  frames.clear();
  act(() => pending.forEach((callback) => callback(now)));
}

// jsdom has no layout, so the element's position is faked.
function placeElementAt(top: number) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    top,
    bottom: top + 40,
  } as DOMRect);
}

const shown = (container: HTMLElement) =>
  container.querySelector('[aria-hidden="true"]')?.textContent;
const spoken = (container: HTMLElement) =>
  container.querySelector(".sr-only")?.textContent;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("CountUp", () => {
  it("renders the final value in server HTML", () => {
    const html = renderToStaticMarkup(<CountUp value={30} suffix=" phút" />);
    const doc = new DOMParser().parseFromString(html, "text/html");

    expect(shown(doc.body)).toBe("30 phút");
    expect(spoken(doc.body)).toBe("30 phút");
  });

  it("keeps the value when reduced motion is preferred", () => {
    stubMotionPreference(true);
    stubIntersectionObserver();
    placeElementAt(5000);

    const { container } = render(<CountUp value={24} />);

    expect(shown(container)).toBe("24");
    expect(observe).not.toHaveBeenCalled();
  });

  it("keeps the value without IntersectionObserver", () => {
    stubMotionPreference(false);
    vi.stubGlobal("IntersectionObserver", undefined);
    placeElementAt(5000);

    const { container } = render(<CountUp value={24} />);

    expect(shown(container)).toBe("24");
  });

  it("keeps the value when already in the viewport", () => {
    stubMotionPreference(false);
    stubIntersectionObserver();
    placeElementAt(100);

    const { container } = render(<CountUp value={24} />);

    expect(shown(container)).toBe("24");
    expect(observe).not.toHaveBeenCalled();
  });

  it("counts from 0 to the value once scrolled into view", () => {
    stubMotionPreference(false);
    stubIntersectionObserver();
    stubAnimationFrames();
    placeElementAt(5000);

    const { container } = render(<CountUp value={100} durationMs={1000} />);
    expect(shown(container)).toBe("0");
    expect(spoken(container)).toBe("100");
    expect(observerOptions).toEqual({ threshold: 0.5 });

    act(() => intersect(false));
    expect(frames.size).toBe(0);

    act(() => intersect(true));
    expect(disconnect).toHaveBeenCalled();
    runFrame(2000);
    expect(shown(container)).toBe("0");
    runFrame(2500);
    expect(shown(container)).toBe("88"); // easeOutCubic(0.5) = 0.875
    runFrame(3200);
    expect(shown(container)).toBe("100");
    expect(frames.size).toBe(0);
  });

  it("cancels the observer and the pending frame on unmount", () => {
    stubMotionPreference(false);
    stubIntersectionObserver();
    stubAnimationFrames();
    placeElementAt(5000);

    const { unmount } = render(<CountUp value={100} />);
    act(() => intersect(true));
    disconnect.mockClear();
    unmount();

    expect(disconnect).toHaveBeenCalled();
    expect(frames.size).toBe(0);
  });
});
