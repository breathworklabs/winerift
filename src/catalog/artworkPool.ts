type Source = 'steam' | 'gog' | 'epic';
type Sink = (data: string) => void;
type Load = (needed: () => boolean) => Promise<string | null>;
type Task = { load: Load; started: boolean; listeners: Set<Sink> };

// The three stores share one budget. Data URLs use ASCII, so their length
// bounds the encoded payload independently of Chromium's decoded image cache.
export function artworkPool(maxEntries = 192, maxBytes = 40 * 1024 * 1024) {
  const recent = new Map<string, string>();
  const tasks = new Map<string, Task>();
  let active = 0;
  let bytes = 0;

  function forget(key: string) {
    bytes -= recent.get(key)!.length;
    recent.delete(key);
  }
  function retain(key: string, image: string) {
    if (image.length > maxBytes) return;
    recent.set(key, image);
    bytes += image.length;
    while (recent.size > maxEntries || bytes > maxBytes) forget(recent.keys().next().value!);
  }
  async function run(key: string, task: Task) {
    try {
      const image = await task.load(() => task.listeners.size > 0);
      if (image && task.listeners.size) {
        retain(key, image);
        for (const sink of task.listeners) sink(image);
      }
    } catch {
      // A missing cover keeps the placeholder. The next request may retry.
    } finally {
      active--;
      if (tasks.get(key) === task) tasks.delete(key);
      pump();
    }
  }
  function pump() {
    for (const [key, task] of tasks) {
      if (active >= 4) break;
      if (task.started) continue;
      task.started = true;
      active++;
      void run(key, task);
    }
  }
  function request(source: Source, key: string, load: Load, sink: Sink) {
    key = source + '/' + key;
    const hit = recent.get(key);
    if (hit) {
      recent.delete(key);
      recent.set(key, hit);
      sink(hit);
      return;
    }
    const task = tasks.get(key) ?? { load, listeners: new Set<Sink>(), started: false };
    task.listeners.add(sink);
    tasks.set(key, task);
    pump();
    return () => {
      task.listeners.delete(sink);
      if (!task.started && !task.listeners.size && tasks.get(key) === task) tasks.delete(key);
    };
  }
  function clear(source?: Source) {
    for (const key of recent.keys()) {
      if (!source || key.startsWith(source + '/')) forget(key);
    }
    for (const [key, task] of tasks) {
      if (source && !key.startsWith(source + '/')) continue;
      task.listeners.clear();
      tasks.delete(key);
    }
  }
  return { request, clear };
}

export const catalogArt = artworkPool();
