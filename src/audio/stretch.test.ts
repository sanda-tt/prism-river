import { afterEach, expect, test, vi } from "vitest";
import { stretchInWorker } from "./stretch";

class SilentWorker extends EventTarget {
  static latest: SilentWorker;
  postMessage = vi.fn();
  terminate = vi.fn();

  constructor() {
    super();
    SilentWorker.latest = this;
  }
}

const context = {} as BaseAudioContext;
function mono(duration: number): AudioBuffer {
  return { duration, sampleRate: 48000, numberOfChannels: 1, getChannelData: () => new Float32Array(1) } as unknown as AudioBuffer;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("a silent Worker times out, with extra time for a longer output", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", SilentWorker);
  const results: string[] = [];
  const start = (duration: number, tempo: number, label: string) => {
    const settled = stretchInWorker(context, mono(duration), { tempo, semitones: 0 })
      .then(() => results.push(label + ":success"), (error: Error) => {
        expect(error.message).toContain("時間内に終わりませんでした");
        results.push(label);
      });
    return { settled, worker: SilentWorker.latest };
  };

  const short = start(1, 1, "short");
  const long = start(2, 0.5, "slow");
  await vi.advanceTimersByTimeAsync(11_000);
  expect(results).toEqual(["short"]);
  expect(short.worker.terminate).toHaveBeenCalledTimes(1);
  expect(long.worker.terminate).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(3_000);
  await Promise.all([short.settled, long.settled]);
  expect(results).toEqual(["short", "slow"]);
  expect(long.worker.terminate).toHaveBeenCalledTimes(1);
});

test("aborting a Worker clears its deadline and preserves the abort reason", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", SilentWorker);
  const abort = new AbortController();
  const result = stretchInWorker(context, mono(1), { tempo: 1, semitones: 0 }, abort.signal);
  const worker = SilentWorker.latest;
  const reason = new Error("superseded");
  const checked = expect(result).rejects.toBe(reason);
  abort.abort(reason);
  await checked;
  await vi.advanceTimersByTimeAsync(20_000);
  expect(worker.terminate).toHaveBeenCalledTimes(1);
});
