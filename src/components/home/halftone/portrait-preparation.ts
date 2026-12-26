/** A superseded callback cannot publish a field, even if cancellation races it. */
export function createPortraitPreparation(
  schedule: (callback: () => void) => number,
  cancel: (handle: number) => void,
): { request: (callback: () => void) => void; cancel: () => void } {
  let handle = 0;
  let generation = 0;
  const cancelPending = () => {
    generation += 1;
    if (handle) cancel(handle);
    handle = 0;
  };
  return {
    request(callback) {
      cancelPending();
      const requestedGeneration = generation;
      handle = schedule(function preparePortraitInNextTask() {
        if (requestedGeneration !== generation) return;
        handle = 0;
        callback();
      });
    },
    cancel: cancelPending,
  };
}
