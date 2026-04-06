import { Project } from './types';

const DB_NAME = 'rca-selectabeat-db';
const STORE = 'projects';

const dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open(DB_NAME, 1);
  req.onerror = () => reject(req.error);
  req.onupgradeneeded = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains(STORE)) {
      db.createObjectStore(STORE, { keyPath: 'id' });
    }
  };
  req.onsuccess = () => resolve(req.result);
});

const txDone = <T>(request: IDBRequest<T>, tx: IDBTransaction): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.onerror = () => reject(tx.error);
  });

export const saveProject = async (project: Project): Promise<void> => {
  const db = await dbPromise;
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  await txDone(store.put({ ...project, updatedAt: Date.now() }), tx);
};

export const listProjects = async (): Promise<Project[]> => {
  const db = await dbPromise;
  const tx = db.transaction(STORE, 'readonly');
  const store = tx.objectStore(STORE);
  const res = await txDone(store.getAll(), tx);
  return (res as Project[]).sort((a, b) => b.updatedAt - a.updatedAt);
};

export const deleteProject = async (id: string): Promise<void> => {
  const db = await dbPromise;
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  await txDone(store.delete(id), tx);
};

export const getProject = async (id: string): Promise<Project | undefined> => {
  const db = await dbPromise;
  const tx = db.transaction(STORE, 'readonly');
  const store = tx.objectStore(STORE);
  const result = await txDone(store.get(id), tx);
  return result as Project | undefined;
};
