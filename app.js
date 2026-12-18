
/* =====================================
   GEOSAMPLE IDENTITY 2.0
   OFFLINE APPLICATION
===================================== */

/* =====================================
   SAFE SESSION STORAGE
===================================== */

const geoSampleSessionFallback = {};
const geoSampleLocalFallback = {};

function getGeoSampleSessionItem(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (error) {
    return geoSampleSessionFallback[key] || null;
  }
}

function setGeoSampleSessionItem(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch (error) {
    geoSampleSessionFallback[key] = String(value);
  }
}

function removeGeoSampleSessionItem(key) {
  try {
    window.localStorage.removeItem(key);
  } catch (error) {
    delete geoSampleSessionFallback[key];
  }
}

/* =====================================
   SAFE LOCAL STORAGE
===================================== */

function getGeoSampleLocalItem(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (error) {
    return geoSampleLocalFallback[key] || null;
  }
}

function setGeoSampleLocalItem(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch (error) {
    geoSampleLocalFallback[key] = String(value);
  }
}
function removeGeoSampleLocalItem(key) {
  try {
    window.localStorage.removeItem(key);
  } catch (error) {
    delete geoSampleLocalFallback[key];
  }
}

/* =====================================
   ONLINE CONNECTION
===================================== */

const GEOSAMPLE_API_URL =
  "https://script.google.com/macros/s/AKfycbzV1wLbJ3_Ffwy_Uw82c4F9HwgUVXi3Y-k-l3HuOhd13g06rdS9ixNnDWSkrDgJy5ea8Q/exec";

const GEOSAMPLE_SYNC_BATCH_SIZE = 25;

var offlineAuthToken =
  getGeoSampleSessionItem("geosampleOfflineToken") || "";

var currentOfflineUser = null;

let offlineDeviceStatus =
  getGeoSampleLocalItem("geosampleDeviceStatus") || "UNKNOWN";

let syncInProgress = false;

/* =====================================
   DEVICE IDENTIFICATION
===================================== */

function getOfflineDeviceID() {

  let deviceID = getGeoSampleLocalItem("geosampleDeviceID");

  if (!deviceID) {

    deviceID = "GS-" + (
      window.crypto && crypto.randomUUID
        ? crypto.randomUUID()
        : Date.now() + "-" + Math.random().toString(36).slice(2, 12)
    );

    setGeoSampleLocalItem("geosampleDeviceID", deviceID);
     console.log(
  "Saved GeoSample Device ID:",
  getGeoSampleLocalItem("geosampleDeviceID")
);
  }

  return deviceID;
}


/* =====================================
   UNIQUE SYNCHRONISATION KEY
===================================== */

function createSyncKey() {

  if (window.crypto && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return "GS-SYNC-" +
    Date.now() + "-" +
    Math.random().toString(36).slice(2, 15);
}


/* =====================================
   ONLINE API REQUEST
===================================== */

async function geosampleApiRequest(action, data = {}) {

  if (!navigator.onLine) {
    throw new Error("No internet connection. Please connect and try again.");
  }

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 30000);

  try {

    console.log("GeoSample API request:", action);

    const response = await fetch(GEOSAMPLE_API_URL, {
      method: "POST",
      redirect: "follow",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      body: JSON.stringify({
        action,
        ...data
      }),
      signal: controller.signal
    });

    const responseText = await response.text();

    console.log("GeoSample API HTTP status:", response.status);
    console.log("GeoSample API raw response:", responseText);

    let result;

    try {
      result = JSON.parse(responseText);
    } catch (error) {
      throw new Error(
        "The online system did not return valid JSON. Response: " +
        responseText.substring(0, 300)
      );
    }

    if (!response.ok) {
      throw new Error("HTTP error: " + response.status);
    }

    if (!result || !result.success) {
      throw new Error(
        result?.message || "The online system rejected the request."
      );
    }

    return result.data;

  } catch (error) {

    if (error.name === "AbortError") {
      throw new Error(
        "The GeoSample API request timed out after 30 seconds."
      );
    }

    console.error("GeoSample API error:", error);
    throw error;

  } finally {
    clearTimeout(timeout);
  }
}


/* =====================================
   DEVICE REGISTRATION
===================================== */

async function registerCurrentOfflineDevice() {

  if (!offlineAuthToken || !currentOfflineUser) {
    throw new Error("Please log in again.");
  }

  const deviceID = getOfflineDeviceID();

  const result = await geosampleApiRequest(
    "registerDevice",
    {
      token: offlineAuthToken,
      deviceID,
      deviceName: navigator.userAgent.substring(0, 100)
    }
  );

  offlineDeviceStatus = result.status || "UNKNOWN";

 setGeoSampleLocalItem(
  "geosampleDeviceStatus",
  offlineDeviceStatus
);
  return result;
}


/* =====================================
   APPLICATION STARTUP
===================================== */

async function startGeoSampleApp() {
  console.log("GEOSAMPLE STARTUP RUNNING");

  updateConnectionStatus();
  console.log("GeoSample application startup started.");

  registerServiceWorker();

  window.addEventListener("online", updateConnectionStatus);
  window.addEventListener("offline", updateConnectionStatus);

  const params = new URLSearchParams(window.location.search);
  const sampleId = params.get("id");
  const project = params.get("project");
  const status = params.get("status");

  // Public pending QR links do not require login.
  if (sampleId && status === "PENDING" && project !== null) {
    showPage("qr");
    return;
  }

  // Display the login page immediately.
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  document.getElementById("login").classList.add("active");

  try {
    await openDatabase();

    console.log("DATABASE OPENED SUCCESSFULLY");

    showPage("login");
    console.log("LOGIN PAGE ACTIVATED");

    if (sampleId) {
      showPage("qr");
      return;
    }

    const savedUser =
      getGeoSampleSessionItem("geosampleOfflineUser");

    const sessionExpiresAt = Number(
      getGeoSampleSessionItem("geosampleOfflineSessionExpiresAt") || 0
    );

    if (
      offlineAuthToken &&
      savedUser &&
      sessionExpiresAt > Date.now()
    ) {
      try {
        currentOfflineUser = JSON.parse(savedUser);

        showPage("dashboard");
        updateLoggedInUser();

        if (navigator.onLine) {
          try {
            const deviceResult =
              await registerCurrentOfflineDevice();

            updateDeviceStatusMessage(deviceResult);

          } catch (error) {
            console.error("Device verification error:", error);

            updateDeviceStatusMessage({
              status: "ERROR",
              message: error.message
            });
          }
        }

      } catch (error) {
        console.error("Saved login error:", error);

        clearOfflineLogin();
        showPage("login");
      }

    } else {
      clearOfflineLogin();
      showPage("login");
    }

  } catch (error) {
    console.error("GeoSample startup error:", error);

    const statusElement =
      document.getElementById("connectionStatus");

    if (statusElement) {
      statusElement.textContent = navigator.onLine
        ? "ONLINE - Local database unavailable"
        : "OFFLINE - Local database unavailable";
    }

    const message =
      document.getElementById("loginMessage");

    if (message) {
      message.textContent =
        "Local database could not be opened. Please check your browser and try again.";
    }
  }
}

/* =====================================
   DEVICE STATUS MESSAGE
===================================== */

function updateDeviceStatusMessage(result) {

  const message =
    document.getElementById("dashboardMessage");

  if (!message) return;

  if (result.status === "Active") {

    message.textContent =
      "Device approved. You can retrieve your Sample ID allocations.";

  } else if (result.status === "ERROR") {

    message.textContent =
      "Device verification could not be completed: " +
      (result.message || "Please try again.");

  } else {

    message.textContent =
      "Device registered successfully. Pending Administrator approval. " +
      "You cannot retrieve allocations until the device is approved.";
  }
}


/* =====================================
   ONLINE GEOSAMPLE LOGIN
===================================== */

async function loginOfflineUser(event) {

  event.preventDefault();

  const message =
    document.getElementById("loginMessage");

  const button =
    document.getElementById("loginButton");

  const userID =
    document.getElementById("loginUserID").value.trim();

  const password =
    document.getElementById("loginPassword").value;

  message.textContent = "";
  button.disabled = true;
  button.textContent = "Signing in...";

  try {

    message.textContent =
      "Connecting to the online system...";

    const result =
      await geosampleApiRequest("login", {
        userID,
        password
      });

    if (!result || result.role !== "Geologist") {
      throw new Error(
        "Only Geologists can access offline registration."
      );
    }

    if (!result.token) {
      throw new Error(
        "The online system did not return a login session."
      );
    }

    offlineAuthToken = result.token;

    currentOfflineUser = {
      userID: result.userID,
      firstName: result.firstName || "",
      surname: result.surname || "",
      role: result.role,
      displayName:
        `${result.firstName || ""} ${result.surname || ""}`.trim()
    };

    setGeoSampleSessionItem(
      "geosampleOfflineToken",
      offlineAuthToken
    );

    setGeoSampleSessionItem(
      "geosampleOfflineUser",
      JSON.stringify(currentOfflineUser)
    );
setGeoSampleSessionItem(
  "geosampleOfflineSessionExpiresAt",
  Date.now() + (7 * 24 * 60 * 60 * 1000)
);
    message.textContent =
      "Registering this device...";

    const deviceResult =
      await registerCurrentOfflineDevice();

    document.getElementById("loginPassword").value = "";

    showPage("dashboard");
    updateLoggedInUser();
    updateDeviceStatusMessage(deviceResult);

    message.textContent = "";

  } catch (error) {

    console.error("Login error:", error);

    message.textContent =
      "Login process stopped: " +
      (error.message || "Unknown error");

  } finally {

    button.disabled = false;
    button.textContent = "Log In";
  }
}


/* =====================================
   LOGGED-IN USER
===================================== */

function updateLoggedInUser() {

  const element =
    document.getElementById("loggedInUser");

  if (element && currentOfflineUser) {

    element.textContent =
      "Logged in as: " +
      currentOfflineUser.displayName +
      " (" + currentOfflineUser.role + ")";
  }
}


/* =====================================
   CLEAR LOGIN
===================================== */
function clearOfflineLogin() {

  offlineAuthToken = "";
  currentOfflineUser = null;

  removeGeoSampleSessionItem("geosampleOfflineToken");
  removeGeoSampleSessionItem("geosampleOfflineUser");
  removeGeoSampleSessionItem("geosampleOfflineSessionExpiresAt");
}


/* =====================================
   LOG OUT
===================================== */

function logoutOfflineUser() {

  clearOfflineLogin();

  const password =
    document.getElementById("loginPassword");

  const message =
    document.getElementById("loginMessage");

  if (password) password.value = "";
  if (message) message.textContent = "";

  showPage("login");
}


/* =====================================
   SERVICE WORKER
===================================== */

function registerServiceWorker() {

  if ("serviceWorker" in navigator) {

    navigator.serviceWorker.register("./service-worker.js")
      .catch(error => console.error(error));
  }
}


/* =====================================
   CONNECTION STATUS
===================================== */

function updateConnectionStatus() {

  const element =
    document.getElementById("connectionStatus");

  if (!element) return;

  element.textContent = navigator.onLine
    ? "ONLINE - Local storage ready"
    : "OFFLINE - Working on this device";
}


/* =====================================
   PAGE NAVIGATION
===================================== */


function showPage(pageId) {

  const protectedPages = [
    "dashboard",
    "allocation",
    "registration",
    "database",
    "sync"
  ];

  if (
    protectedPages.includes(pageId) &&
    !currentOfflineUser
  ) {
    pageId = "login";
  }

  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  const page =
    document.getElementById(pageId);

  if (page) {
    page.classList.add("active");
  }

  if (pageId === "dashboard") {
    refreshDashboard().catch(console.error);
  }

  if (pageId === "allocation") {
    loadAllocationModule();
  }

  if (pageId === "registration") {
    loadRegistrationModule();
  }

  if (pageId === "database") {
    loadDatabaseModule();
  }

  if (pageId === "sync") {
    loadSyncModule();
  }

  if (pageId === "qr") {

    loadQRModule().catch(error => {

      console.error("QR Module Error:", error);

      const container =
        document.getElementById("qrContent");

      if (container) {
        container.innerHTML =
          "<p>QR loading error: " +
          escapeHTML(error.message) +
          "</p>";
      }
    });
  }
}


/* =====================================
   DASHBOARD COUNTS
===================================== */

async function refreshDashboard() {

  try {

    const counts =
      await getDashboardCounts();

    const sampleCount =
      document.getElementById("sampleCount");

    const allocationCount =
      document.getElementById("allocationCount");

    const pendingCount =
      document.getElementById("pendingCount");

    const databaseCount =
      document.getElementById("databaseRecordCount");

    if (sampleCount) {
      sampleCount.textContent = counts.samples;
    }

    if (allocationCount) {
      allocationCount.textContent = counts.allocations;
    }

    if (pendingCount) {
      pendingCount.textContent = counts.pending;
    }

    if (databaseCount) {
      databaseCount.textContent = counts.databaseRecords;
    }

    if (!offlineAuthToken) {

      const dashboardMessage =
        document.getElementById("dashboardMessage");

      if (dashboardMessage) {
        dashboardMessage.textContent =
          "Local database is ready.";
      }
    }

  } catch (error) {

    console.error("Dashboard refresh error:", error);

    const message =
      document.getElementById("dashboardMessage");

    if (message) {
      message.textContent =
        "Unable to refresh dashboard counts: " + error.message;
    }
  }
}


/* =====================================
   OFFLINE ID ALLOCATION MODULE
===================================== */

async function loadAllocationModule() {

  const container =
    document.getElementById("allocationContent");

  if (!container) return;

  container.innerHTML = `

    <p id="allocationDeviceStatus"></p>

    <button
      type="button"
      id="retrieveAllocationsPageButton"
    >
      Retrieve My Allocations
    </button>

    <p id="allocationMessage"></p>

    <hr>

    <h3>Saved Allocations</h3>

    <div id="allocationList"></div>
  `;

  const button =
    document.getElementById("retrieveAllocationsPageButton");

  if (button) {
    button.addEventListener(
      "click",
      retrieveOnlineAllocations
    );
  }

  const statusElement =
    document.getElementById("allocationDeviceStatus");

  if (statusElement) {
    statusElement.textContent =
      "Device status: " + offlineDeviceStatus;
  }

  await displayAllocations();
}


/* =====================================
   RETRIEVE ONLINE ALLOCATIONS
===================================== */

async function retrieveOnlineAllocations(event) {

  const message =
    document.getElementById("allocationMessage") ||
    document.getElementById("dashboardAllocationSummary");

  const button =
    event?.currentTarget ||
    document.getElementById("retrieveAllocationsPageButton") ||
    document.getElementById("retrieveAllocationsButton");

  function setMessage(text) {
    if (message) message.textContent = text;
  }

  if (!offlineAuthToken || !currentOfflineUser) {
    setMessage(
      "Please log in again using your online GeoSample account."
    );
    return;
  }

  if (!navigator.onLine) {
    setMessage(
      "Connect to the internet to retrieve your allocations."
    );
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = "Checking device approval...";
  }

  try {

    const deviceID = getOfflineDeviceID();

    await geosampleApiRequest("verifyDevice", {
      token: offlineAuthToken,
      deviceID: deviceID
    });

    offlineDeviceStatus = "Active";

   setGeoSampleLocalItem(
  "geosampleDeviceStatus",
  offlineDeviceStatus
);

    if (button) {
      button.textContent = "Retrieving allocations...";
    }

    const allocationPackage = await geosampleApiRequest(
      "getAllocations",
      {
        token: offlineAuthToken,
        deviceID: deviceID
      }
    );

    // Process allocations deleted by the Administrator.
    const deletedAllocationIDs = Array.isArray(
      allocationPackage.deletedAllocationIDs
    )
      ? allocationPackage.deletedAllocationIDs
      : [];

    let deletedCount = 0;

    for (const allocationID of deletedAllocationIDs) {

      const id = String(allocationID || "").trim();

      if (!id) continue;

      const existing = await getRecord("allocations", id);

      if (existing) {
        await deleteRecord("allocations", id);
        deletedCount++;
      }

      // Registered samples are deliberately NOT deleted.
    }

    const onlineAllocations = Array.isArray(
      allocationPackage.allocations
    )
      ? allocationPackage.allocations
      : [];

    if (!onlineAllocations.length) {

      setMessage(
        "No active allocations were returned. " +
        deletedCount + " deleted allocation(s) removed from this device. " +
       "Registered samples remain safe."
      );

      await displayAllocations();
      await loadRegistrationAllocations();
      await refreshDashboard();

      return;
    }

    let savedCount = 0;

    for (const item of onlineAllocations) {

      const allocationId =
        String(item.allocationID || "").trim();

      if (!allocationId) continue;

      const existing = await getRecord(
        "allocations",
        allocationId
      );

      const startNumber = Number(item.startNumber);
      const endNumber = Number(item.endNumber);

      if (
        !Number.isInteger(startNumber) ||
        !Number.isInteger(endNumber) ||
        startNumber < 1 ||
        endNumber < startNumber
      ) {
        console.warn(
          "Skipping invalid online allocation:",
          item
        );
        continue;
      }

      let nextNumber = existing
        ? Math.max(
            Number(existing.nextNumber) || startNumber,
            startNumber
          )
        : startNumber;

      nextNumber = Math.min(
        nextNumber,
        endNumber + 1
      );

      const onlineStatus =
        String(item.status || "Active").trim().toUpperCase();

      const allocation = {

        allocationId: allocationId,

        project: String(item.projectName || ""),

        prefix: String(item.prefix || "").toUpperCase(),

        digits: Number(item.digits),

        includeYear:
          item.includeYear === true ||
          String(item.includeYear).toLowerCase() === "true",

        numberingYear:
          Number(item.numberingYear) ||
          new Date().getFullYear(),

        startNumber: startNumber,

        endNumber: endNumber,

        nextNumber: nextNumber,

        allocatedTo:
          String(item.userID || currentOfflineUser.userID),

        geologistName:
          currentOfflineUser.displayName,

        deviceID:
          String(item.deviceID || deviceID),

      status:
  onlineStatus === "COMPLETED" ||
  onlineStatus === "CLOSED"
    ? "COMPLETED"
    : nextNumber > endNumber
      ? "EXHAUSTED"
      : "ACTIVE",

        source: "ONLINE",

        retrievedAt:
          allocationPackage.retrievedAt ||
          new Date().toISOString()
      };

      await saveRecord("allocations", allocation);

      savedCount++;
    }

    setMessage(
      savedCount + " online allocation(s) retrieved and saved on this device. " +
      deletedCount + " deleted allocation(s) removed. " +
      "Registered samples were preserved."
    );

    await displayAllocations();
    await loadRegistrationAllocations();
    await refreshDashboard();

  } catch (error) {

    console.error("Allocation retrieval error:", error);

    setMessage(
      error.message ||
      "Unable to retrieve allocations from the online system."
    );

  } finally {

    if (button) {
      button.disabled = false;
      button.textContent = "Retrieve My Allocations";
    }
  }
}


/* =====================================
   DISPLAY SAVED ALLOCATIONS
===================================== */

async function displayAllocations() {

  const container =
    document.getElementById("allocationList");

  const allocations =
    await getAllRecords("allocations");

  const onlineAllocations =
    allocations.filter(item => item.source === "ONLINE");

  if (container) {

    if (!onlineAllocations.length) {

      container.innerHTML =
        "<p>No online allocations have been retrieved on this device yet.</p>";

    } else {

      container.innerHTML =
        onlineAllocations.map(item => {

          const remaining = Math.max(
            0,
            Number(item.endNumber) - Number(item.nextNumber) + 1
          );

          const completed =
            String(item.status).toUpperCase() === "COMPLETED";

          return `

            <div class="stat-card" style="margin-bottom:12px;">

              <strong>${escapeHTML(item.project)}</strong>

              <p>Prefix: ${escapeHTML(item.prefix)}</p>

              <p>
                Range: ${item.startNumber} - ${item.endNumber}
              </p>

              <p>Remaining IDs: ${remaining}</p>

              <p>
                Allocated to: ${escapeHTML(item.allocatedTo)}
              </p>

              <p>Status: ${escapeHTML(item.status)}</p>

              <p>Source: Main online GeoSample system</p>

              ${
                completed
                  ? `<p><strong>Allocation completed.</strong></p>`
                  : `
                    <button
                      type="button"
                      onclick="markAllocationComplete('${escapeHTML(item.allocationId)}')"
                    >
                      Mark Complete
                    </button>
                  `
              }

            </div>
          `;

        }).join("");
    }
  }

  await updateDashboardAllocationSummary();
}

/* =====================================
   SAMPLE REGISTRATION
===================================== */


async function loadRegistrationModule() {

  const container =
    document.getElementById("registrationContent");

  if (!container) return;

  container.innerHTML = `

    <h3>Register Geological Sample</h3>

    <form id="sampleForm">

      <label>Project Name</label>

      <select id="registrationAllocation" required>
        <option value="">Loading projects...</option>
      </select>

      <label>Sample ID</label>

      <input
        id="generatedSampleId"
        readonly
        placeholder="Select project first"
      >

      <label>Sample Type</label>

      <select id="sampleType" required>
        <option value="">Select sample type</option>
        <option>Soil Sample</option>
        <option>Rock Sample</option>
      </select>

      <label>Sampling Site</label>
      <input id="samplingSite" required>

      <label>Registered By / Geologist</label>

      <input
        id="registeredBy"
        required
        readonly
      >

      <label>Sampling Method</label>
      <input id="samplingMethod">

      <label>Sample Colour</label>
      <input id="sampleColour">

      <label>Geological Description / Observations</label>
      <textarea id="geologicalDescription" rows="4"></textarea>

      <label>Comments</label>
      <textarea id="sampleComments" rows="3"></textarea>

      <hr>

      <h3>GPS Coordinates</h3>

      <label>Latitude</label>

      <input
        id="gpsLatitude"
        type="number"
        step="any"
        placeholder="e.g. -13.9500"
        required
      >

      <label>Longitude</label>

      <input
        id="gpsLongitude"
        type="number"
        step="any"
        placeholder="e.g. 33.7833"
        required
      >

      <label>GPS Accuracy (metres)</label>

      <input
        id="gpsAccuracy"
        type="number"
        step="any"
        min="0.1"
        placeholder="e.g. 5"
        required
      >

      <hr>

      <button type="submit">
        Save Sample Offline
      </button>

    </form>

    <p id="registrationMessage"></p>

    <div id="latestSampleQR"></div>

    <hr>

    <h3>Registered Samples</h3>

    <div id="registeredSampleList"></div>
  `;

  const registeredByInput =
    document.getElementById("registeredBy");

  if (registeredByInput && currentOfflineUser) {
    registeredByInput.value =
      currentOfflineUser.displayName;
  }

  document.getElementById("registrationAllocation")
    .addEventListener("change", prepareNextSampleId);

  document.getElementById("sampleForm")
    .addEventListener("submit", saveOfflineSample);

  await loadRegistrationAllocations();
  await loadRegisteredSamples();
}

/* =====================================
   LOAD AVAILABLE ONLINE ALLOCATIONS
===================================== */

async function loadRegistrationAllocations() {

  const select =
    document.getElementById("registrationAllocation");

  if (!select) return;

  const allocations =
    await getAllRecords("allocations");

  const thisDeviceID =
    getOfflineDeviceID();

  const active = allocations.filter(item =>
    item.source === "ONLINE" &&
    item.deviceID === thisDeviceID &&
    item.status === "ACTIVE" &&
    Number(item.nextNumber) <= Number(item.endNumber)
  );

  select.innerHTML =
    '<option value="">Select project name</option>';

  active.forEach(item => {

    const option =
      document.createElement("option");

    option.value = item.allocationId;
    option.textContent = item.project;

    select.appendChild(option);
  });

  if (!active.length) {

    select.innerHTML =
      '<option value="">No projects available. Retrieve allocations first.</option>';
  }
}

/* =====================================
   PREPARE NEXT SAMPLE ID
===================================== */

async function prepareNextSampleId() {

  const allocationId =
    document.getElementById("registrationAllocation").value;

  const allocation =
    await getRecord("allocations", allocationId);

  if (!allocation) {

    document.getElementById("generatedSampleId").value = "";
    return;
  }

  const number = String(allocation.nextNumber)
    .padStart(allocation.digits, "0");

  let sampleId =
    `${allocation.prefix}-${number}`;

  if (allocation.includeYear) {
    sampleId += `/${allocation.numberingYear}`;
  }

  document.getElementById("generatedSampleId").value =
    sampleId;
}

/* =====================================
   SAVE GEOLOGICAL SAMPLE OFFLINE
===================================== */

async function saveOfflineSample(event) {

  event.preventDefault();

  const message =
    document.getElementById("registrationMessage");

  const allocationId =
    document.getElementById("registrationAllocation").value;

  try {

    const allocation =
      await getRecord("allocations", allocationId);

    if (!allocation || allocation.status !== "ACTIVE") {
      message.textContent =
        "Please select a valid active allocation.";
      return;
    }

    if (allocation.nextNumber > allocation.endNumber) {
      message.textContent =
        "This allocation has no remaining Sample IDs.";
      return;
    }

    const expectedNumber =
      allocation.nextNumber;

    const expectedId =
      `${allocation.prefix}-${String(expectedNumber)
        .padStart(allocation.digits, "0")}` +
      (allocation.includeYear
        ? `/${allocation.numberingYear}`
        : "");

    const sampleId =
      document.getElementById("generatedSampleId").value;

    if (sampleId !== expectedId) {
      message.textContent =
        "Sample ID has changed. Please reselect the project.";
      return;
    }

    const latitudeText =
      document.getElementById("gpsLatitude").value.trim();

    const longitudeText =
      document.getElementById("gpsLongitude").value.trim();

    const accuracyText =
      document.getElementById("gpsAccuracy").value.trim();

    if (
      latitudeText === "" ||
      longitudeText === "" ||
      accuracyText === ""
    ) {
      message.textContent =
        "Please provide latitude, longitude and GPS accuracy.";
      return;
    }

    const latitude = Number(latitudeText);
    const longitude = Number(longitudeText);
    const accuracy = Number(accuracyText);

    if (
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90
    ) {
      message.textContent =
        "Invalid latitude. Latitude must be between -90 and 90.";
      return;
    }

    if (
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180
    ) {
      message.textContent =
        "Invalid longitude. Longitude must be between -180 and 180.";
      return;
    }

    if (!Number.isFinite(accuracy) || accuracy <= 0) {
      message.textContent =
        "Please enter a valid GPS accuracy greater than zero.";
      return;
    }

    if (accuracy > 10) {
      message.textContent =
        "GPS accuracy is greater than 10 metres. Please obtain a more accurate location.";
      return;
    }

    const sampleType =
      document.getElementById("sampleType").value;

    const samplingSite =
      document.getElementById("samplingSite").value.trim();

    const geologistName =
      currentOfflineUser
        ? currentOfflineUser.displayName
        : "";

    if (!sampleType || !samplingSite || !geologistName) {
      message.textContent =
        "Complete all required sample details. Please log in again if your Geologist name is missing.";
      return;
    }

    // Generate a permanent synchronisation key now.
    const sample = {

      syncKey: createSyncKey(),

      sampleId,
      allocationId,
      project: allocation.project,
      sampleType,
      samplingSite,
      registeredBy: geologistName,
      leadingGeologist: geologistName,

      samplingMethod:
        document.getElementById("samplingMethod").value.trim(),

      sampleColour:
        document.getElementById("sampleColour").value.trim(),

      geologicalDescription:
        document.getElementById("geologicalDescription").value.trim(),

      comments:
        document.getElementById("sampleComments").value.trim(),

      latitude,
      longitude,
      gpsAccuracy: accuracy,
      gpsMethod: "MANUAL",
      capturedAt: new Date().toISOString(),
      syncStatus: "PENDING",
      syncAttempts: 0
    };

    const existingSample =
      await getSampleById(sampleId);

    if (existingSample) {
      message.textContent =
        "This Sample ID has already been registered.";
      return;
    }

    const db = await openDatabase();

    await new Promise((resolve, reject) => {

      const transaction = db.transaction(
        ["samples", "allocations"],
        "readwrite"
      );

      const sampleStore =
        transaction.objectStore("samples");

      const allocationStore =
        transaction.objectStore("allocations");

      const allocationRequest =
        allocationStore.get(allocationId);

      let failure = null;

      allocationRequest.onsuccess = () => {

        const currentAllocation =
          allocationRequest.result;

        if (
          !currentAllocation ||
          currentAllocation.status !== "ACTIVE" ||
          currentAllocation.nextNumber !== expectedNumber ||
          currentAllocation.nextNumber > currentAllocation.endNumber
        ) {
          failure = new Error(
            "The allocation has changed. Please select the project again."
          );

          transaction.abort();
          return;
        }

        sampleStore.add(sample);

        currentAllocation.nextNumber += 1;

        // Exhaustion is not server-confirmed completion.
        if (
          currentAllocation.nextNumber >
          currentAllocation.endNumber
        ) {
          currentAllocation.status = "EXHAUSTED";
        }

        allocationStore.put(currentAllocation);
      };

      allocationRequest.onerror = () => {
        failure = allocationRequest.error;
        transaction.abort();
      };

      transaction.oncomplete = () => resolve();

      transaction.onerror = () => {
        reject(
          failure ||
          transaction.error ||
          new Error("Sample transaction failed.")
        );
      };

      transaction.onabort = () => {
        reject(
          failure ||
          transaction.error ||
          new Error("Sample transaction was cancelled.")
        );
      };
    });

    message.textContent =
      `Sample ${sampleId} saved successfully on this device.`;

    const qrContainer =
      document.getElementById("latestSampleQR");

    if (qrContainer) {

      qrContainer.innerHTML = `
        <p>Sample ID: <strong>${escapeHTML(sampleId)}</strong></p>
        <button type="button" id="printSavedSampleQR">
          Print QR Code
        </button>
      `;

      document.getElementById("printSavedSampleQR")
        .addEventListener("click", () => {
          printSampleQR(sampleId);
        });
    }

    document.getElementById("sampleForm").reset();

    document.getElementById("registeredBy").value =
      geologistName;

    document.getElementById("generatedSampleId").value = "";

    await loadRegistrationAllocations();
    await loadRegisteredSamples();
    await refreshDashboard();

  } catch (error) {

    console.error("Offline sample saving error:", error);

    message.textContent =
      error.message || "Unable to save the sample.";
  }
}


/* =====================================
   DISPLAY REGISTERED SAMPLES
===================================== */

async function loadRegisteredSamples() {

  const container =
    document.getElementById("registeredSampleList");

  if (!container) return;

  const samples =
    await getAllRecords("samples");

  if (!samples.length) {

    container.innerHTML =
      "<p>No samples registered yet.</p>";

    return;
  }

  container.innerHTML =
    samples.slice().reverse().map(sample => `

      <div class="stat-card" style="margin-bottom:12px;">

        <strong>${escapeHTML(sample.sampleId)}</strong>

        <p>Project: ${escapeHTML(sample.project)}</p>

        <p>Type: ${escapeHTML(sample.sampleType)}</p>

        <p>Site: ${escapeHTML(sample.samplingSite)}</p>

        <p>Registered by: ${escapeHTML(sample.registeredBy)}</p>

        <p>GPS: ${escapeHTML(sample.latitude)}, ${escapeHTML(sample.longitude)}</p>

        <p>GPS accuracy: ${escapeHTML(sample.gpsAccuracy)} metres</p>

        <p>GPS method: Manual</p>

        <p>Status: ${escapeHTML(sample.syncStatus)}</p>

        <button
          type="button"
          class="print-existing-qr"
          data-sample-id="${escapeHTML(sample.sampleId)}"
        >
          Print QR Label
        </button>

      </div>

    `).join("");

  container.querySelectorAll(".print-existing-qr")
    .forEach(button => {

      button.addEventListener("click", () => {
        printSampleQR(button.dataset.sampleId);
      });
    });
}


/* =====================================
   SAMPLE DATABASE MODULE
===================================== */

async function loadDatabaseModule() {

  const container =
    document.getElementById("databaseContent");

  if (!container) return;

  container.innerHTML = `

    <input
      type="search"
      id="databaseSearch"
      placeholder="Search Saved Samples..."
      autocomplete="off"
    >

    <p id="databaseRecordSummary"></p>

    <div id="databaseSampleList"></div>
  `;

  const searchInput =
    document.getElementById("databaseSearch");

  searchInput.addEventListener("input", () => {
    displayDatabaseSamples(searchInput.value);
  });

  await displayDatabaseSamples("");
}


/* =====================================
   DISPLAY AND SEARCH DATABASE SAMPLES
===================================== */

async function displayDatabaseSamples(searchTerm = "") {

  const container =
    document.getElementById("databaseSampleList");

  const summary =
    document.getElementById("databaseRecordSummary");

  if (!container) return;

  const samples =
    await getAllRecords("samples");

  const term =
    String(searchTerm || "").trim().toLowerCase();

  const filtered = samples.filter(sample => {

    const searchable = [

      sample.sampleId,
      sample.project,
      sample.sampleType,
      sample.samplingSite,
      sample.registeredBy,
      sample.syncStatus

    ].join(" ").toLowerCase();

    return searchable.includes(term);
  });

  if (summary) {
    summary.textContent =
      `${filtered.length} of ${samples.length} sample record(s) displayed.`;
  }

  if (!filtered.length) {

    container.innerHTML =
      samples.length
        ? "<p>No matching sample records were found.</p>"
        : "<p>No samples have been saved on this device yet.</p>";

    return;
  }

  container.innerHTML =
    filtered.slice().reverse().map(sample => `

      <div class="stat-card" style="margin-bottom:12px;">

        <strong>${escapeHTML(sample.sampleId)}</strong>

        <p>Project: ${escapeHTML(sample.project)}</p>

        <p>Sample Type: ${escapeHTML(sample.sampleType)}</p>

        <p>Sampling Site: ${escapeHTML(sample.samplingSite)}</p>

        <p>Registered By: ${escapeHTML(sample.registeredBy)}</p>

        <p>
          GPS: ${escapeHTML(sample.latitude)},
          ${escapeHTML(sample.longitude)}
        </p>

        <p>GPS Accuracy: ${escapeHTML(sample.gpsAccuracy)} metres</p>

        <p>
          Date Registered:
          ${sample.capturedAt
            ? escapeHTML(new Date(sample.capturedAt).toLocaleString())
            : "Not recorded"}
        </p>

        <p>
          Synchronisation Status:
          <strong>${escapeHTML(sample.syncStatus)}</strong>
        </p>

        <button
          type="button"
          class="database-qr-button"
          data-sample-id="${escapeHTML(sample.sampleId)}"
        >
          View QR Record
        </button>

      </div>

    `).join("");

  container.querySelectorAll(".database-qr-button")
    .forEach(button => {

      button.addEventListener("click", () => {

        showPage("qr");

        const searchInput =
          document.getElementById("qrSearchInput");

        if (searchInput) {
          searchInput.value = button.dataset.sampleId;
          findSampleForQR(button.dataset.sampleId);
        }
      });
    });
}


/* =====================================
   SAMPLE CUSTODY PLACEHOLDER
===================================== */

function loadCustodyModule() {

  const container =
    document.getElementById("custodyContent");

  if (!container) return;

  container.innerHTML = `

    <h3>Sample Custody</h3>

    <p>
      This module is reserved for recording and tracking
      the transfer of geological samples between responsible
      persons or locations.
    </p>

    <p>
      Sample custody functionality has not yet been activated.
    </p>
  `;
}



/* =====================================
   BUILD PUBLIC ONLINE SAMPLE RECORD LINK
===================================== */
function buildSampleLink(sample) {

  const onlineGeoSampleURL =
    "https://script.google.com/macros/s/AKfycbzV1wLbJ3_Ffwy_Uw82c4F9HwgUVXi3Y-k-l3HuOhd13g06rdS9ixNnDWSkrDgJy5ea8Q/exec";

  const offlineAppURL =
    "https://amos-shumba.github.io/GeoSample-Offline/";

  const syncStatus =
    String(sample.syncStatus || "PENDING").toUpperCase();

  if (syncStatus === "SYNCED") {

    const url = new URL(onlineGeoSampleURL);
    url.searchParams.set("id", sample.sampleId);

    return url.toString();
  }

  const url = new URL(offlineAppURL);

  url.searchParams.set("id", sample.sampleId);
  url.searchParams.set("project", sample.project || "");
  url.searchParams.set("status", "PENDING");

  return url.toString();
}

/* =====================================
   QR SAMPLE TRACKING
===================================== */

async function loadQRModule() {

  const container = document.getElementById("qrContent");

  if (!container) return;

  const params = new URLSearchParams(window.location.search);

  const scannedSampleId = params.get("id");
  const project = params.get("project");
  const status = params.get("status");

  // Public pending QR display
  if (scannedSampleId && status === "PENDING" && project !== null) {
     const dashboardButton =
  document.getElementById("qrDashboardButton");

if (dashboardButton) {
  dashboardButton.style.display = "none";
}

const pageTitle =
  document.getElementById("qrPageTitle");

if (pageTitle) {
  pageTitle.style.display = "none";
}

    container.innerHTML = `
      <div class="stat-card">
        <h2>Geological Sample Record</h2>

        <p><strong>Sample ID</strong></p>
        <p>${escapeHTML(scannedSampleId)}</p>

        <p><strong>Project Name</strong></p>
        <p>${escapeHTML(project || "Not available")}</p>

        <p><strong>Status</strong></p>
        <p>Pending Synchronisation</p>
      </div>
    `;

    return;
  }

  // Normal QR search
  container.innerHTML = `
    <form id="qrSearchForm">
      <label for="qrSearchInput">Sample ID</label>
      <input
        type="text"
        id="qrSearchInput"
        placeholder="Enter Sample ID"
        autocomplete="off"
        required
      >
      <button type="submit">Find Sample</button>
    </form>

    <p id="qrSearchMessage"></p>
    <div id="qrSearchResult"></div>
  `;

  document.getElementById("qrSearchForm")
    .addEventListener("submit", async event => {
      event.preventDefault();

      const sampleId =
        document.getElementById("qrSearchInput").value.trim();

      await findSampleForQR(sampleId);
    });

  if (scannedSampleId) {
    document.getElementById("qrSearchInput").value = scannedSampleId;
    await findSampleForQR(scannedSampleId);
  }
}

/* =====================================
   FIND SAMPLE FOR QR
===================================== */

async function findSampleForQR(sampleId) {

  const message = document.getElementById("qrSearchMessage");
  const result = document.getElementById("qrSearchResult");

  if (!message || !result) return;

  result.innerHTML = "";

  if (!sampleId) {
    message.textContent = "Please enter a Sample ID.";
    return;
  }

  try {

    const sample = await getSampleById(sampleId);

    // Handle a pending QR link opened on another device.
    if (!sample) {

      const params = new URLSearchParams(window.location.search);

      const project = params.get("project");
      const status = params.get("status");

      if (status === "PENDING" && project !== null) {

        message.textContent = "Sample found.";

        result.innerHTML = `
          <div class="stat-card">
            <p><strong>Sample ID</strong></p>
            <p>${escapeHTML(sampleId)}</p>

            <p><strong>Project Name</strong></p>
            <p>${escapeHTML(project || "Not available")}</p>

            <p><strong>Status</strong></p>
            <p>Pending Synchronisation</p>
          </div>
        `;

        return;
      }

      message.textContent = "Sample not found on this device.";
      return;
    }

    message.textContent = "Sample found successfully.";

    // Display QR code for both pending and synced samples.
    renderSampleQR(sample, "qrSearchResult", true);

  } catch (error) {

    console.error(error);

    message.textContent =
      "Unable to search for this sample: " + error.message;
  }
}

/* =====================================
   GENERATE QR CODE
===================================== */


function renderSampleQR(sample, containerId, showPrintButton) {

  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = "";

  if (typeof QRCode === "undefined") {
    container.innerHTML = "<p>QR library is not available.</p>";
    return;
  }
const sampleLink = buildSampleLink(sample);

  const card = document.createElement("div");
  card.className = "stat-card";
  card.style.marginTop = "18px";
  card.style.padding = "20px";
  card.style.textAlign = "left";

  const heading = document.createElement("h3");
  heading.textContent = "Complete Geological Sample Record";

  const sampleId = document.createElement("h2");
  sampleId.textContent = sample.sampleId;
  sampleId.style.color = "#174d38";

  const qrHeading = document.createElement("p");
  qrHeading.textContent =
    "Scan this QR code to open the sample record in the online GeoSample system.";

  const qrHolder = document.createElement("div");
  qrHolder.style.display = "flex";
  qrHolder.style.justifyContent = "center";
  qrHolder.style.margin = "18px auto";

  const details = document.createElement("div");
  details.style.lineHeight = "1.7";

  const fields = [
    ["Project", sample.project],
    ["Sample Type", sample.sampleType],
    ["Sampling Site", sample.samplingSite],
    ["Registered By", sample.registeredBy],
    ["Sampling Method", sample.samplingMethod],
    ["Sample Colour", sample.sampleColour],
    ["Latitude", sample.latitude],
    ["Longitude", sample.longitude],
    ["GPS Accuracy", sample.gpsAccuracy ? sample.gpsAccuracy + " metres" : ""],
    ["GPS Method", sample.gpsMethod],
    ["Sampling Date", sample.capturedAt ? new Date(sample.capturedAt).toLocaleString() : ""],
    ["Geological Description", sample.geologicalDescription],
    ["Comments", sample.comments],
    ["Synchronisation Status", sample.syncStatus]
  ];

  fields.forEach(([label, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      const paragraph = document.createElement("p");
      const strong = document.createElement("strong");

      strong.textContent = label + ": ";
      paragraph.appendChild(strong);
      paragraph.appendChild(document.createTextNode(String(value)));

      details.appendChild(paragraph);
    }
  });

  const linkLabel = document.createElement("p");
  linkLabel.textContent = "Online sample record link:";
  linkLabel.style.fontWeight = "bold";

  const link = document.createElement("a");
  link.href = sampleLink;
  link.textContent = sampleLink;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.style.overflowWrap = "anywhere";

  const regenerateButton = document.createElement("button");
  regenerateButton.type = "button";
  regenerateButton.textContent = "Regenerate QR Code";
  regenerateButton.style.marginTop = "12px";

 regenerateButton.addEventListener("click", function () {
console.log("Regenerate QR button clicked");
  try {

    qrHolder.innerHTML = "";

    new QRCode(qrHolder, {
      text: buildSampleLink(sample),
      width: 260,
      height: 260,
      colorDark: "#000000",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.H
    });

    alert("QR code regenerated successfully.");

  } catch (error) {

    console.error("QR regeneration error:", error);
    alert("Unable to regenerate QR code: " + error.message);

  }

});

  card.appendChild(heading);
  card.appendChild(sampleId);
  card.appendChild(qrHeading);
  card.appendChild(qrHolder);
  card.appendChild(details);
  card.appendChild(linkLabel);
  card.appendChild(link);
  card.appendChild(regenerateButton);

  if (showPrintButton) {
    const printButton = document.createElement("button");
    printButton.type = "button";
    printButton.textContent = "Print QR Label";

    printButton.addEventListener("click", () => {
      printSampleQR(sample.sampleId);
    });

    card.appendChild(printButton);
  }

  container.appendChild(card);

  try {
    new QRCode(qrHolder, {
      text: sampleLink,
      width: 260,
      height: 260,
      colorDark: "#000000",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.H
    });
  } catch (error) {
    console.error(error);
    qrHolder.innerHTML = "<p>Unable to generate this QR code.</p>";
  }
}



/* =====================================
   PRINT QR LABEL
===================================== */

async function printSampleQR(sampleId) {

  const printWindow = window.open("", "_blank");

  if (!printWindow) {
    alert("Please allow pop-ups to print QR labels.");
    return;
  }

  try {

    const sample = await getSampleById(sampleId);

    if (!sample) {
      printWindow.close();
      alert("Sample not found.");
      return;
    }

    if (typeof QRCode === "undefined") {
      printWindow.close();
      alert("The local QR library is not available.");
      return;
    }

    const temporaryQR = document.createElement("div");

    new QRCode(temporaryQR, {
      text: buildSampleLink(sample),
      width: 400,
      height: 400,
      colorDark: "#000000",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.H
    });

    const canvas = temporaryQR.querySelector("canvas");
    const image = temporaryQR.querySelector("img");

    let qrImage = "";

    if (canvas) {
      qrImage = canvas.toDataURL("image/png");
    } else if (image) {
      qrImage = image.src;
    }

    if (!qrImage) {
      printWindow.close();
      alert("QR image could not be prepared.");
      return;
    }

    const safeId = escapeHTML(sample.sampleId);
    const safeProject = escapeHTML(sample.project);
    const safeSite = escapeHTML(sample.samplingSite);

    const labelHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>Sample QR Label - ${safeId}</title>

        <style>
          * {
            box-sizing: border-box;
          }

          body {
            margin: 0;
            padding: 10px;
            font-family: Arial, sans-serif;
            color: #174d38;
          }

          .label {
            width: 75mm;
            margin: 0 auto;
            padding: 5mm;
            border: 1px solid #174d38;
            text-align: center;
          }

          .qr {
            width: 42mm;
            height: 42mm;
            display: block;
            margin: 5px auto 10px;
          }

          .sample-id {
            font-size: 18pt;
            font-weight: bold;
            margin: 8px 0;
          }

          .details {
            font-size: 10pt;
            line-height: 1.6;
            overflow-wrap: anywhere;
          }

          @media print {
            @page {
              margin: 3mm;
            }

            body {
              padding: 0;
            }

            .label {
              border: none;
            }
          }
        </style>
      </head>

      <body>
        <div class="label">

          <img
            class="qr"
            src="${qrImage}"
            alt="Sample QR Code"
          >

          <div class="sample-id">${safeId}</div>

          <div class="details">
            <strong>Project Name:</strong> ${safeProject}<br>
            <strong>Site:</strong> ${safeSite}
          </div>

        </div>
      </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(labelHTML);
    printWindow.document.close();

    printWindow.onload = function () {
      printWindow.focus();
      printWindow.print();
    };

  } catch (error) {

    console.error(error);
    printWindow.close();

    alert("Unable to prepare QR label: " + error.message);
  }
}


/* =====================================
   SYNCHRONISATION MODULE
===================================== */

async function loadSyncModule() {

  const container =
    document.getElementById("syncContent");

  if (!container) return;

  container.innerHTML = `

    <div class="statistics">

      <div class="stat-card">
        <span>Total Saved</span>
        <strong id="syncTotal">0</strong>
      </div>

      <div class="stat-card">
        <span>Pending</span>
        <strong id="syncPending">0</strong>
      </div>

      <div class="stat-card">
        <span>Synchronised</span>
        <strong id="syncCompleted">0</strong>
      </div>

      <div class="stat-card">
        <span>Needs Attention</span>
        <strong id="syncFailed">0</strong>
      </div>

    </div>

    <p id="syncConnectionMessage"></p>

    <button
      type="button"
      id="startSyncButton"
    >
      Synchronise Pending Samples
    </button>

    <button
      type="button"
      id="refreshSyncButton"
    >
      Refresh
    </button>

    <p id="syncMessage" role="status"></p>

    <hr>

    <div id="syncSampleList"></div>
  `;

  document.getElementById("startSyncButton")
    .addEventListener("click", synchronisePendingSamples);

  document.getElementById("refreshSyncButton")
    .addEventListener("click", refreshSyncDisplay);

  await refreshSyncDisplay();
}


/* =====================================
   REFRESH SYNCHRONISATION DISPLAY
===================================== */

async function refreshSyncDisplay() {

  const samples =
    await getAllRecords("samples");

  const total = samples.length;

  const pending =
    samples.filter(item => item.syncStatus !== "SYNCED");

  const completed =
    samples.filter(item => item.syncStatus === "SYNCED");

  const failed =
    samples.filter(item =>
      item.syncStatus !== "SYNCED" &&
      Boolean(item.lastSyncError)
    );

  const totalElement =
    document.getElementById("syncTotal");

  const pendingElement =
    document.getElementById("syncPending");

  const completedElement =
    document.getElementById("syncCompleted");

  const failedElement =
    document.getElementById("syncFailed");

  if (totalElement) totalElement.textContent = total;
  if (pendingElement) pendingElement.textContent = pending.length;
  if (completedElement) completedElement.textContent = completed.length;
  if (failedElement) failedElement.textContent = failed.length;

  const connectionMessage =
    document.getElementById("syncConnectionMessage");

  if (connectionMessage) {

    connectionMessage.textContent = navigator.onLine
      ? "Internet connection available. You can synchronise your records."
      : "You are offline. Your records remain safely stored on this device.";
  }

  const container =
    document.getElementById("syncSampleList");

  if (!container) return;

  if (!samples.length) {

    container.innerHTML =
      "<p>No locally saved samples are available.</p>";

  } else {

    container.innerHTML =
      samples.slice().reverse().map(sample => {

        const isSynced =
          sample.syncStatus === "SYNCED";

        const statusText =
          isSynced
            ? "SYNCHRONISED"
            : sample.lastSyncError
              ? "PENDING - ATTENTION REQUIRED"
              : "PENDING";

        return `

          <div class="stat-card" style="margin-bottom:12px;">

            <strong>${escapeHTML(sample.sampleId)}</strong>

            <p>Project: ${escapeHTML(sample.project)}</p>

            <p>Sampling Site: ${escapeHTML(sample.samplingSite)}</p>

            <p>Status: ${statusText}</p>

            <p>Attempts: ${Number(sample.syncAttempts || 0)}</p>

            ${
              sample.syncedAt
                ? `<p>Uploaded: ${escapeHTML(new Date(sample.syncedAt).toLocaleString())}</p>`
                : ""
            }

            ${
              sample.lastSyncError
                ? `<p style="color:#a33;">Message: ${escapeHTML(sample.lastSyncError)}</p>`
                : ""
            }

          </div>
        `;

      }).join("");
  }

  const syncButton =
    document.getElementById("startSyncButton");

  if (syncButton) {

    syncButton.disabled =
      syncInProgress ||
      !navigator.onLine ||
      pending.length === 0;

    syncButton.textContent =
      syncInProgress
        ? "Synchronisation in progress..."
        : pending.length === 0
          ? "All Samples Synchronised"
          : "Synchronise Pending Samples";
  }

  await refreshDashboard();
}


/* =====================================
   PREPARE SAMPLE FOR ONLINE UPLOAD
===================================== */

function prepareSampleForSync(sample) {

  return {

    syncKey: sample.syncKey,

    sampleID: sample.sampleId,

    sampleType: sample.sampleType,

    site: sample.samplingSite,

    gpsLatitude: sample.latitude,

    gpsLongitude: sample.longitude,

    gpsAccuracy: sample.gpsAccuracy,

    gpsMethod: sample.gpsMethod || "MANUAL",

    capturedAt: sample.capturedAt,

    samplingMethod: sample.samplingMethod || "",

    sampleColor: sample.sampleColour || "",

    description: sample.geologicalDescription || "",

    leadingGeologist: sample.registeredBy || "",

    comments: sample.comments || ""
  };
}


/* =====================================
   READ SERVER SAMPLE RESULTS
===================================== */

function getServerSampleResults(result) {

  if (Array.isArray(result)) {
    return result;
  }

  if (result && Array.isArray(result.results)) {
    return result.results;
  }

  if (result && Array.isArray(result.sampleResults)) {
    return result.sampleResults;
  }

  if (result && Array.isArray(result.records)) {
    return result.records;
  }

  return [];
}


/* =====================================
   INTERPRET SERVER CONFIRMATION
===================================== */

function isServerSampleConfirmed(serverResult) {

  if (!serverResult) return false;

  const status = String(
    serverResult.status ||
    serverResult.result ||
    ""
  ).toLowerCase().replace(/[\s-]+/g, "_");

  return (
    status === "synced" ||
    status === "already_synced" ||
    status === "success"
  );
}


/* =====================================
   SYNCHRONISE PENDING SAMPLES
===================================== */

async function synchronisePendingSamples() {

  if (syncInProgress) return;

  const message =
    document.getElementById("syncMessage");

  const button =
    document.getElementById("startSyncButton");

  if (!message) return;

  if (!offlineAuthToken || !currentOfflineUser) {

    message.textContent =
      "Please log in again using your online GeoSample account.";

    return;
  }

  if (!navigator.onLine) {

    message.textContent =
      "You are offline. Connect to the internet before synchronising.";

    return;
  }

  syncInProgress = true;

  if (button) {
    button.disabled = true;
    button.textContent = "Synchronisation in progress...";
  }

  message.textContent =
    "Preparing pending samples...";

  let totalConfirmed = 0;
  let totalFailed = 0;

  try {

    const deviceID =
      getOfflineDeviceID();

    const allSamples =
      await getAllRecords("samples");

    const pendingSamples =
      allSamples.filter(sample => sample.syncStatus !== "SYNCED");

    if (!pendingSamples.length) {

      message.textContent =
        "There are no pending samples to synchronise.";

      return;
    }

    const preparedSamples = [];

    for (const originalSample of pendingSamples) {

      const sample = {
        ...originalSample
      };

      if (!sample.syncKey) {
        sample.syncKey = createSyncKey();
      }

      if (!sample.allocationId) {

        sample.lastSyncError =
          "Missing Offline Allocation ID. This sample cannot be uploaded.";

        await saveRecord("samples", sample);
        totalFailed++;

        continue;
      }

      if (
        !Number.isFinite(Number(sample.latitude)) ||
        !Number.isFinite(Number(sample.longitude)) ||
        !Number.isFinite(Number(sample.gpsAccuracy))
      ) {

        sample.lastSyncError =
          "Invalid GPS information. Check the saved sample.";

        await saveRecord("samples", sample);
        totalFailed++;

        continue;
      }

      if (
        !sample.sampleId ||
        !sample.sampleType ||
        !sample.samplingSite ||
        !sample.capturedAt
      ) {

        sample.lastSyncError =
          "Required sample information is missing.";

        await saveRecord("samples", sample);
        totalFailed++;

        continue;
      }

      await saveRecord("samples", sample);
      preparedSamples.push(sample);
    }

    if (!preparedSamples.length) {

      message.textContent =
        "No valid pending samples were available for upload. Please check the sample records.";

      return;
    }

    const allocationGroups = new Map();

    for (const sample of preparedSamples) {

      if (!allocationGroups.has(sample.allocationId)) {
        allocationGroups.set(sample.allocationId, []);
      }

      allocationGroups.get(sample.allocationId).push(sample);
    }

    let processed = 0;

    const totalToProcess =
      preparedSamples.length;

    for (const [allocationID, allocationSamples] of allocationGroups) {

      const allocation =
        await getRecord("allocations", allocationID);

      if (!allocation) {

        for (const sample of allocationSamples) {

          sample.lastSyncError =
            "The original allocation was not found on this device.";

          await saveRecord("samples", sample);
          totalFailed++;
        }

        continue;
      }

      if (
        allocation.deviceID &&
        allocation.deviceID !== deviceID
      ) {

        for (const sample of allocationSamples) {

          sample.lastSyncError =
            "This allocation belongs to a different device.";

          await saveRecord("samples", sample);
          totalFailed++;
        }

        continue;
      }

      for (
        let start = 0;
        start < allocationSamples.length;
        start += GEOSAMPLE_SYNC_BATCH_SIZE
      ) {

        const batchSamples =
          allocationSamples.slice(
            start,
            start + GEOSAMPLE_SYNC_BATCH_SIZE
          );

        const preparedBatch = [];

        for (const sample of batchSamples) {

          sample.syncAttempts =
            Number(sample.syncAttempts || 0) + 1;

          sample.lastSyncAttempt =
            new Date().toISOString();

          sample.lastSyncError = "";

          await saveRecord("samples", sample);

          preparedBatch.push(
            prepareSampleForSync(sample)
          );
        }

        message.textContent =
          `Uploading ${processed + batchSamples.length} of ${totalToProcess} samples...`;

        try {

          const response =
            await geosampleApiRequest(
              "syncSamples",
              {
                token: offlineAuthToken,

                batch: {
                  allocationID,
                  deviceID,
                  samples: preparedBatch
                }
              }
            );

          const serverResults =
            getServerSampleResults(response);

          if (!serverResults.length) {

            throw new Error(
              "The online system did not return individual sample confirmations. Local records have not been marked as synchronised."
            );
          }

          for (const sample of batchSamples) {

            const serverResult =
              serverResults.find(item =>

                String(item.syncKey || "") === String(sample.syncKey) ||

                String(item.sampleID || item.sampleId || "") ===
                  String(sample.sampleId)
              );

            if (
              serverResult &&
              isServerSampleConfirmed(serverResult)
            ) {

              sample.syncStatus = "SYNCED";

              sample.syncedAt =
                response.serverConfirmedAt ||
                new Date().toISOString();

              sample.lastSyncError = "";

              sample.syncResult =
                String(
                  serverResult.status ||
                  serverResult.result ||
                  "synced"
                );

              totalConfirmed++;

            } else {

              sample.syncStatus = "PENDING";

              sample.lastSyncError =
                serverResult
                  ? String(
                      serverResult.message ||
                      serverResult.error ||
                      serverResult.status ||
                      "The server did not confirm this sample."
                    )
                  : "No individual confirmation was returned for this sample.";

              totalFailed++;
            }

            await saveRecord("samples", sample);
          }

        } catch (batchError) {

          console.error(
            "Sample batch synchronisation error:",
            batchError
          );

          for (const sample of batchSamples) {

            sample.syncStatus = "PENDING";

            sample.lastSyncError =
              batchError.message ||
              "Unable to synchronise this sample.";

            await saveRecord("samples", sample);

            totalFailed++;
          }
        }

        processed += batchSamples.length;

        await refreshSyncDisplay();
      }
    }

    message.textContent =
      `Synchronisation finished. Confirmed online: ${totalConfirmed}. Still pending or requiring attention: ${totalFailed}.`;

    await refreshSyncDisplay();
    await loadRegisteredSamples();

  } catch (error) {

    console.error("Synchronisation error:", error);

    message.textContent =
      "Synchronisation could not be completed: " +
      error.message;

  } finally {

    syncInProgress = false;

    await refreshSyncDisplay();
  }
}


/* =====================================
   HTML SAFETY
===================================== */

function escapeHTML(value) {

  return String(value ?? "").replace(/[&<>"']/g, character => ({

    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"

  })[character]);
}


/* =====================================
   START APPLICATION
===================================== */

startGeoSampleApp();

async function markAllocationComplete(allocationId) {

  if (!allocationId) {
    alert("Allocation ID is missing.");
    return;
  }

  const confirmed = confirm(
    "Are you sure you want to mark this allocation as COMPLETED? " +
    "Unused Sample IDs will remain unused. Any registered samples " +
    "that are still pending synchronisation must be uploaded later."
  );

  if (!confirmed) return;

  try {
    const allocation = await getRecord("allocations", allocationId);

    if (!allocation) {
      throw new Error("Allocation was not found on this device.");
    }

    if (String(allocation.status).toUpperCase() === "COMPLETED") {
      alert("This allocation is already completed.");
      return;
    }

    const deviceID = getOfflineDeviceID();

    if (!offlineAuthToken || !deviceID) {
      throw new Error(
        "Your login session or device identification is missing. Please log in again."
      );
    }

    const allSamples = await getAllRecords("samples");

    const allocationSamples = allSamples.filter(sample =>
      String(sample.allocationId || "").trim() ===
      String(allocationId).trim()
    );

    const sampleManifest = allocationSamples.map(sample => ({
      sampleID: String(sample.sampleId || sample.sampleID || "").trim(),
      syncStatus: String(sample.syncStatus || "PENDING").trim().toUpperCase(),
      syncKey: String(sample.syncKey || "").trim()
    }));

    const invalidSample = sampleManifest.find(sample =>
      !sample.sampleID || !sample.syncKey
    );

    if (invalidSample) {
      throw new Error(
        "A locally registered sample is missing its Sample ID or synchronisation key. " +
        "Please check your saved samples before completing this allocation."
      );
    }

    const response = await fetch(GEOSAMPLE_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      body: JSON.stringify({
        action: "completeAllocation",
        token: offlineAuthToken,
        deviceID: deviceID,
        allocationID: allocationId,
        sampleManifest: sampleManifest
      })
    });

    if (!response.ok) {
      throw new Error("Online server returned HTTP " + response.status);
    }

    const result = await response.json();

    if (!result.success) {
      throw new Error(result.message || "Online allocation completion failed.");
    }

    const serverData = result.data || {};

    if (
      serverData.success !== true ||
      String(serverData.status).toUpperCase() !== "COMPLETED"
    ) {
      throw new Error(
        "The online system did not confirm allocation completion."
      );
    }

    allocation.status = "COMPLETED";
    allocation.completedAt =
      serverData.completedAt || new Date().toISOString();

    allocation.sampleManifest = sampleManifest;
    allocation.manifestReportedAt = new Date().toISOString();

    await saveRecord("allocations", allocation);

    await displayAllocations();
    await refreshDashboard();

    const pendingCount = sampleManifest.filter(sample =>
      sample.syncStatus !== "SYNCED"
    ).length;

    alert(
      "Allocation successfully marked COMPLETED.\n\n" +
      "Registered samples: " + sampleManifest.length +
      "\nPending synchronisation: " + pendingCount +
      "\nUnused Sample IDs remain unused."
    );

  } catch (error) {
    console.error("Allocation completion error:", error);

    alert("Could not complete the allocation: " + error.message);
  }
}

