/* ==========================================================================
   js/db.js — IndexedDB Media Storage (Blobs for Visuals, Voiceover, SFX)
   ========================================================================== */

window.OswaDB = (() => {
  const DB_NAME = 'OswaMediaDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'media';

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
          store.createIndex('category', 'category', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  async function addMedia({ projectId, category, file, sceneNumber = '', note = '' }) {
    const db = await openDB();
    const record = {
      id: window.OswaUtils.uid('media'),
      projectId,
      category, // 'visual' | 'voiceover' | 'sfx'
      name: file.name || `ملف_${Date.now()}`,
      mimeType: file.type || 'application/octet-stream',
      size: file.size || 0,
      blob: file,
      sceneNumber: String(sceneNumber || ''),
      note: String(note || ''),
      createdAt: Date.now()
    };

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getProjectMedia(projectId) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.objectStore(STORE_NAME).index('projectId');
      const req = index.getAll(IDBKeyRange.only(projectId));
      req.onsuccess = () => {
        const items = req.result || [];
        items.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function getMediaById(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function updateMediaMeta(id, patch) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const rec = getReq.result;
        if (!rec) {
          resolve(null);
          return;
        }
        const updated = {
          ...rec,
          sceneNumber: patch.sceneNumber !== undefined ? String(patch.sceneNumber) : rec.sceneNumber,
          note: patch.note !== undefined ? String(patch.note) : rec.note,
          name: patch.name !== undefined ? String(patch.name) : rec.name
        };
        store.put(updated);
        tx.oncomplete = () => resolve(updated);
      };
      getReq.onerror = () => reject(getReq.error);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteMedia(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function deleteMediaByProjectIds(projectIds) {
    const idSet = new Set(projectIds || []);
    if (idSet.size === 0) return { deletedCount: 0, freedBytes: 0 };

    const db = await openDB();
    return new Promise((resolve, reject) => {
      let deletedCount = 0;
      let freedBytes = 0;
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          const val = cursor.value;
          if (idSet.has(val.projectId)) {
            deletedCount += 1;
            freedBytes += Number(val.size || (val.blob ? val.blob.size : 0) || 0);
            cursor.delete();
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve({ deletedCount, freedBytes });
      tx.onerror = () => reject(tx.error);
    });
  }

  async function replaceProjectCategoryMedia({ projectId, category, file, note = '' }) {
    const existing = await getProjectMedia(projectId);
    const toRemove = existing.filter(m => m.category === category);
    for (const item of toRemove) {
      await deleteMedia(item.id);
    }
    return addMedia({ projectId, category, file, note });
  }

  async function getStorageStats() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const stats = {
        totalBytes: 0,
        totalCount: 0,
        byCategory: {
          visual: { bytes: 0, count: 0 },
          voiceover: { bytes: 0, count: 0 },
          sfx: { bytes: 0, count: 0 },
          youtube: { bytes: 0, count: 0 }
        },
        byProject: {}
      };
      const tx = db.transaction(STORE_NAME, 'readonly');
      const cursorReq = tx.objectStore(STORE_NAME).openCursor();
      cursorReq.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          const rec = cursor.value;
          const size = Number(rec.size || (rec.blob ? rec.blob.size : 0) || 0);
          stats.totalBytes += size;
          stats.totalCount += 1;
          const isYt = rec.category === 'yt_video' || rec.category === 'yt_thumb';
          const cat = isYt ? 'youtube' : (stats.byCategory[rec.category] ? rec.category : 'visual');
          stats.byCategory[cat].bytes += size;
          stats.byCategory[cat].count += 1;

          if (!stats.byProject[rec.projectId]) {
            stats.byProject[rec.projectId] = { bytes: 0, count: 0 };
          }
          stats.byProject[rec.projectId].bytes += size;
          stats.byProject[rec.projectId].count += 1;
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve(stats);
      tx.onerror = () => reject(tx.error);
    });
  }

  return {
    openDB,
    addMedia,
    replaceProjectCategoryMedia,
    getProjectMedia,
    getMediaById,
    updateMediaMeta,
    deleteMedia,
    deleteMediaByProjectIds,
    getStorageStats
  };
})();
