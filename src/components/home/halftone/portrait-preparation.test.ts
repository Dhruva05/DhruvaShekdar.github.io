import { describe, expect, it, vi } from "vitest";
import { createPortraitPreparation } from "./portrait-preparation";

function taskHarness() {
  let nextHandle = 0;
  const callbacks = new Map<number, () => void>();
  const schedule = vi.fn((callback: () => void) => {
    const handle = ++nextHandle;
    callbacks.set(handle, callback);
    return handle;
  });
  const cancel = vi.fn();
  return { callbacks, schedule, cancel, preparation: createPortraitPreparation(schedule, cancel) };
}

describe("deferred portrait preparation", () => {
  it("defers publication to the scheduled task and releases its completed handle", () => {
    const h = taskHarness();
    const publish = vi.fn();
    h.preparation.request(publish);
    expect(publish).not.toHaveBeenCalled();
    expect(h.callbacks.get(1)!.name).toBe("preparePortraitInNextTask");
    h.callbacks.get(1)!();
    expect(publish).toHaveBeenCalledOnce();
    h.preparation.cancel();
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("prevents a superseded resize from publishing even if its canceled callback fires", () => {
    const h = taskHarness();
    const obsolete = vi.fn();
    const latest = vi.fn();
    h.preparation.request(obsolete);
    h.preparation.request(latest);
    expect(h.cancel).toHaveBeenCalledExactlyOnceWith(1);
    h.callbacks.get(1)!();
    expect(obsolete).not.toHaveBeenCalled();
    h.callbacks.get(2)!();
    expect(latest).toHaveBeenCalledOnce();
  });

  it("prevents publication after error or teardown and can prepare a later request", () => {
    const h = taskHarness();
    const disposed = vi.fn();
    const nextScene = vi.fn();
    h.preparation.request(disposed);
    h.preparation.cancel();
    expect(h.cancel).toHaveBeenCalledExactlyOnceWith(1);
    h.callbacks.get(1)!();
    expect(disposed).not.toHaveBeenCalled();
    h.preparation.request(nextScene);
    h.callbacks.get(2)!();
    expect(nextScene).toHaveBeenCalledOnce();
    expect(disposed).not.toHaveBeenCalled();
  });

  it("cancels a later chunk without allowing further work or publication", () => {
    const h = taskHarness();
    const steps = vi.fn();
    const publish = vi.fn();
    let chunk = 0;
    const advance = () => {
      steps();
      chunk += 1;
      if (chunk === 3) publish();
      else h.preparation.request(advance);
    };
    h.preparation.request(advance);
    h.callbacks.get(1)!();
    h.callbacks.get(2)!();
    expect(steps).toHaveBeenCalledTimes(2);
    h.preparation.cancel();
    expect(h.cancel).toHaveBeenCalledExactlyOnceWith(3);
    h.callbacks.get(3)!();
    expect(steps).toHaveBeenCalledTimes(2);
    expect(publish).not.toHaveBeenCalled();
    expect(h.schedule).toHaveBeenCalledTimes(3);
  });
});
