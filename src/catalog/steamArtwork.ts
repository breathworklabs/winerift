type Kind = 'portrait' | 'hero' | 'header';
type Sink = (data: string) => void;
type Task = { id: number; kind: Kind; remote: boolean; started: boolean; listeners: Set<Sink> };
// Bound both the number and total size of recent images. Scrolling can unmount
// many covers while Steam is slow, so discard work without a visible consumer.
const recent = new Map<string, string>();
const tasks = new Map<string, Task>();
let active = 0;
let bytes = 0;
function retain(key: string, image: string) {
  recent.set(key, image);
  bytes += image.length;
  while (recent.size > 96 || bytes > 40 * 1024 * 1024) {
    const [old, data] = recent.entries().next().value!;
    bytes -= data.length;
    recent.delete(old);
  }
}
async function load(task: Task) {
  const { id, kind, remote, listeners } = task;
  const api = window.gameManager;
  if (!api?.steamLibrary) return null;
  const local = await api.steamLibrary.cover(id, kind);
  if (local || !remote || !listeners.size) return local;
  const file = { header: 'header', portrait: 'library_600x900', hero: 'library_hero' }[kind];
  const standard =
    'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/' + id + '/' + file + '.jpg';
  try {
    return await api.cacheSteamImage(standard, kind);
  } catch {
    if (!listeners.size || kind === 'header') return null;
    // Some Steam games only publish versioned capsule and hero paths.
    const artwork = await api.getSteamArtwork(id);
    const url = kind === 'portrait' ? artwork.portraitImage : artwork.heroImage;
    return url && url !== standard && listeners.size ? await api.cacheSteamImage(url, kind) : null;
  }
}
function processQueue() {
  for (const [key, task] of tasks) {
    if (active >= 4) return;
    if (task.started) continue;
    task.started = true;
    active++;
    void load(task)
      .catch(() => null)
      .then((image) => {
        if (image && task.listeners.size) {
          retain(key, image);
          for (const sink of task.listeners) sink(image);
        }
      })
      .finally(() => {
        active--;
        if (tasks.get(key) === task) tasks.delete(key);
        processQueue();
      });
  }
}
export function requestSteamArt(id: number, kind: Kind, remote: boolean, cache: boolean, sink: Sink) {
  const key = [id, kind, remote, cache].join('/');
  const hit = recent.get(key);
  if (hit) {
    recent.delete(key);
    recent.set(key, hit);
    sink(hit);
    return;
  }
  const task = tasks.get(key) ?? { id, kind, remote, listeners: new Set<Sink>(), started: false };
  task.listeners.add(sink);
  tasks.set(key, task);
  processQueue();
  return () => {
    task.listeners.delete(sink);
    if (!task.started && !task.listeners.size) tasks.delete(key);
  };
}
export function clearSteamArt() {
  recent.clear();
  bytes = 0;
  for (const task of tasks.values()) task.listeners.clear();
  tasks.clear();
}
