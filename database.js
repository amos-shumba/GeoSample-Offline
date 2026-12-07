
const DB_NAME = "GeoSampleIdentity2";
const DB_VERSION = 1;

let geoSampleDB = null;
let databasePromise = null;

function openDatabase() {
  if (geoSampleDB) {
    return Promise.resolve(geoSampleDB);
  }

  if (databasePromise) {
    return databasePromise;
  }

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = function(event) {
      const db = event.target.result;

      if (!db.objectStoreNames.contains("samples")) {
        const samples = db.createObjectStore("samples", {
          keyPath: "localId",
          autoIncrement: true
        });
        samples.createIndex("sampleId", "sampleId", { unique: true });
        samples.createIndex("syncStatus", "syncStatus", { unique: false });
      }

      if (!db.objectStoreNames.contains("allocations")) {
        const allocations = db.createObjectStore("allocations", {
          keyPath: "allocationId"
        });
        allocations.createIndex("project", "project", { unique: false });
        allocations.createIndex("status", "status", { unique: false });
      }

      if (!db.objectStoreNames.contains("custodyEvents")) {
        const custody = db.createObjectStore("custodyEvents", {
          keyPath: "eventId"
        });
        custody.createIndex("sampleId", "sampleId", { unique: false });
        custody.createIndex("syncStatus", "syncStatus", { unique: false });
      }
    };

    request.onsuccess = function(event) {
      geoSampleDB = event.target.result;

      geoSampleDB.onversionchange = function() {
        geoSampleDB.close();
        geoSampleDB = null;
        databasePromise = null;
      };

      resolve(geoSampleDB);
    };

    request.onerror = function() {
      databasePromise = null;
      reject(request.error);
    };

    request.onblocked = function() {
      console.warn("Database upgrade is blocked by another open tab.");
    };
  });

  return databasePromise;
}

async function saveRecord(storeName, record) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const request = transaction.objectStore(storeName).put(record);

    let savedKey;

    request.onsuccess = () => {
      savedKey = request.result;
    };

    transaction.oncomplete = () => resolve(savedKey);

    transaction.onerror = () => reject(transaction.error);

    transaction.onabort = () => reject(
      transaction.error || new Error("Database transaction aborted.")
    );
  });
}

async function addRecord(storeName, record) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const request = transaction.objectStore(storeName).add(record);

    let savedKey;

    request.onsuccess = () => {
      savedKey = request.result;
    };

    transaction.oncomplete = () => resolve(savedKey);

    transaction.onerror = () => reject(transaction.error);

    transaction.onabort = () => reject(
      transaction.error || new Error("Database transaction aborted.")
    );
  });
}

async function getAllRecords(storeName) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, "readonly")
      .objectStore(storeName).getAll();

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getRecord(storeName, key) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, "readonly")
      .objectStore(storeName).get(key);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function deleteRecord(storeName, key) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");

    transaction.objectStore(storeName).delete(key);

    transaction.oncomplete = () => resolve(true);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function countRecords(storeName) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, "readonly")
      .objectStore(storeName).count();

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getSampleById(sampleId) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const request = db.transaction("samples", "readonly")
      .objectStore("samples").index("sampleId").get(sampleId);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getDashboardCounts() {
  const [samples, allocations, custodyEvents] = await Promise.all([
    getAllRecords("samples"),
    getAllRecords("allocations"),
    getAllRecords("custodyEvents")
  ]);

  return {
    samples: samples.length,
    allocations: allocations.filter(
      item => item.status === "ACTIVE"
    ).length,
    pending:
      samples.filter(item => item.syncStatus === "PENDING").length +
      custodyEvents.filter(item => item.syncStatus === "PENDING").length,
    custody: custodyEvents.length
  };
}
