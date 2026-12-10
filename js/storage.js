const DATABASE = 'lyricforge';
const STORE = 'files';
const PROJECT_KEY = 'lyricforge.project';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, action) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function saveFile(key, value) {
  try {
    await withStore('readwrite', (store) => store.put(value, key));
  } catch {
  }
}

export async function loadFile(key) {
  try {
    return await withStore('readonly', (store) => store.get(key));
  } catch {
    return undefined;
  }
}

export async function removeFile(key) {
  try {
    await withStore('readwrite', (store) => store.delete(key));
  } catch {
  }
}

export function saveProject(project) {
  try {
    localStorage.setItem(PROJECT_KEY, JSON.stringify(project));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedProject() {
  try {
    const text = localStorage.getItem(PROJECT_KEY);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}
