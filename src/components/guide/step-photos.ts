// ═══════════════════════════════════════════════════════════════════════════
// BUILD GUIDES — progress photos per step (browser only)
//
// A builder can add photos to each step as they go: proof for the
// customer, a record of what's behind the siding. They're kept on this
// device (IndexedDB), per build and step, shrunk to a sensible size; never
// uploaded. Sharing one goes through the phone's own share sheet.
// ═══════════════════════════════════════════════════════════════════════════

export interface StepPhoto {
  id: string;
  /** The build: a design's token, "project:<id>", or "custom:<plan key>" */
  build: string;
  step: string;
  created: number;
  blob: Blob;
}

const DB = "sn-build-photos";
const STORE = "photos";
/** Longest side kept, px: sharp on a phone, light in storage */
const MAX_SIDE = 1600;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: "id" });
      store.createIndex("build", "build");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = work(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

/** A photo shrunk to MAX_SIDE as a JPEG; the original if it can't be decoded here */
async function shrink(file: Blob): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.82));
    return out ?? file;
  } catch {
    return file;
  }
}

export async function addStepPhoto(build: string, step: string, file: Blob): Promise<StepPhoto> {
  const photo: StepPhoto = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, build, step, created: Date.now(), blob: await shrink(file) };
  await run("readwrite", (s) => s.put(photo));
  return photo;
}

/** Every photo of a build, oldest first */
export async function listBuildPhotos(build: string): Promise<StepPhoto[]> {
  const all = await run<StepPhoto[]>("readonly", (s) => s.index("build").getAll(build));
  return all.sort((a, b) => a.created - b.created);
}

export async function deleteStepPhoto(id: string): Promise<void> {
  await run("readwrite", (s) => s.delete(id));
}

/** Whether this browser can keep photos at all (private windows on some browsers can't) */
export const canKeepPhotos = () => typeof indexedDB !== "undefined";
