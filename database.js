
const DB_NAME = "GeoSampleOfflineDB";
const DB_VERSION = 2;

let geoSampleDB = null;
let databasePromise = null;

/* =====================================
   OPEN DATABASE
===================================== */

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

      // SAMPLES
      let samples;

      if (!db.objectStoreNames.contains("samples")) {
        samples = db.createObjectStore("samples", {
          keyPath: "localId",
          autoIncrement: true
        });
      } else {
        samples = event.target.transaction.objectStore("samples");
      }

      if (!samples.indexNames.contains("sampleId")) {
        samples.createIndex("sampleId", "sampleId", {
          unique: true
        });
      }

      if (!samples.indexNames.contains("syncStatus")) {
        samples.createIndex("syncStatus", "syncStatus", {
          unique: false
        });
      }

      // ALLOCATIONS
      let allocations;

      if (!db.objectStoreNames.contains("allocations")) {
        allocations = db.createObjectStore("allocations", {
          keyPath: "allocationId"
        });
      } else {
        allocations = event.target.transaction.objectStore("allocations");
      }

      if (!allocations.indexNames.contains("project")) {
        allocations.createIndex("project", "project", {
          unique: false
        });
      }

      if (!allocations.indexNames.contains("status")) {
        allocations.createIndex("status", "status", {
          unique: false
        });
      }

      // CUSTODY EVENTS
      let custody;

      if (!db.objectStoreNames.contains("custodyEvents")) {
        custody = db.createObjectStore("custodyEvents", {
          keyPath: "eventId"
        });
      } else {
        custody = event.target.transaction.objectStore("custodyEvents");
      }

      if (!custody.indexNames.contains("sampleId")) {
        custody.createIndex("sampleId", "sampleId", {
          unique: false
        });
      }

      if (!custody.indexNames.contains("syncStatus")) {
        custody.createIndex("syncStatus", "syncStatus", {
          unique: false
        });
      }
    };

    request.onsuccess = function(event) {
      geoSampleDB = event.target.result;

      geoSampleDB.onversionchange = function() {
        geoSampleDB.close();
        geoSampleDB = null;
        databasePromise = null;
      };

      geoSampleDB.onclose = function() {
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
      console.warn(
        "Database upgrade is blocked. Close other GeoSample tabs."
      );
    };
  });

  return databasePromise;
}

/* =====================================
   SAVE OR UPDATE RECORD
===================================== */

async function saveRecord(storeName, record) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");

    const request = transaction
      .objectStore(storeName)
      .put(record);

    let savedKey;

    request.onsuccess = () => {
      savedKey = request.result;
    };

    transaction.oncomplete = () => resolve(savedKey);

    transaction.onerror = () => {
      reject(transaction.error);
    };

    transaction.onabort = () => {
      reject(
        transaction.error ||
        new Error("Database transaction aborted.")
      );
    };
  });
}

/* =====================================
   ADD NEW RECORD
===================================== */

async function addRecord(storeName, record) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");

    const request = transaction
      .objectStore(storeName)
      .add(record);

    let savedKey;

    request.onsuccess = () => {
      savedKey = request.result;
    };

    transaction.oncomplete = () => resolve(savedKey);

    transaction.onerror = () => {
      reject(transaction.error);
    };

    transaction.onabort = () => {
      reject(
        transaction.error ||
        new Error("Database transaction aborted.")
      );
    };
  });
}

/* =====================================
   GET ALL RECORDS
===================================== */

async function getAllRecords(storeName) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const request = db
      .transaction(storeName, "readonly")
      .objectStore(storeName)
      .getAll();

    request.onsuccess = () => resolve(request.result);

    request.onerror = () => reject(request.error);
  });
}

/* =====================================
   GET ONE RECORD
===================================== */

async function getRecord(storeName, key) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const request = db
      .transaction(storeName, "readonly")
      .objectStore(storeName)
      .get(key);

    request.onsuccess = () => resolve(request.result);

    request.onerror = () => reject(request.error);
  });
}

/* =====================================
   DELETE RECORD
===================================== */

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

/* =====================================
   COUNT RECORDS
===================================== */

async function countRecords(storeName) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const request = db
      .transaction(storeName, "readonly")
      .objectStore(storeName)
      .count();

    request.onsuccess = () => resolve(request.result);

    request.onerror = () => reject(request.error);
  });
}

/* =====================================
   FIND SAMPLE BY SAMPLE ID
===================================== */

async function getSampleById(sampleId) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    const request = db
      .transaction("samples", "readonly")
      .objectStore("samples")
      .index("sampleId")
      .get(sampleId);

    request.onsuccess = () => resolve(request.result);

    request.onerror = () => reject(request.error);
  });
}

/* =====================================
   DASHBOARD COUNTS
===================================== */

async function getDashboardCounts() {
  const [samples, allocations, custodyEvents] =
    await Promise.all([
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
      samples.filter(
        item => item.syncStatus === "PENDING"
      ).length +
      custodyEvents.filter(
        item => item.syncStatus === "PENDING"
      ).length,

    custody: custodyEvents.length
  };
}
