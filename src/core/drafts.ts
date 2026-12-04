const storeName = "drafts";
const draftKey = "latest";
let connection: Promise<IDBDatabase> | undefined;

export type Draft = { id: string; updatedAt: number; title: string; project: ArrayBuffer };

function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("webphotoshoop-workspace", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        connection = undefined;
      };
      resolve(request.result);
    };
  });
  return connection;
}

export async function readDraft() {
  const db = await database();
  return new Promise<Draft | undefined>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).get(draftKey);
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

// The read and write share one transaction, so an older tab cannot overwrite a newer draft.
export async function writeDraft(draft: Draft | undefined, previousId: string | undefined) {
  const db = await database();
  return new Promise<{ written: boolean; current?: Draft }>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    const request = store.get(draftKey);
    let result: { written: boolean; current?: Draft };
    request.onsuccess = () => {
      const current: Draft | undefined = request.result;
      if (current?.id !== previousId) {
        result = { written: false, current };
        return;
      }
      if (draft) store.put(draft, draftKey);
      else store.delete(draftKey);
      result = { written: true, current: draft };
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error);
  });
}
