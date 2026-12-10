/* =====================================
   GEOSAMPLE ONLINE CONNECTION
===================================== */

/* =====================================
   SAFE SESSION STORAGE
===================================== */

const geoSampleSessionFallback = {};

function getGeoSampleSessionItem(key) {
  try {
    return window.sessionStorage.getItem(key);
  } catch (error) {
    return geoSampleSessionFallback[key] || null;
  }
}

function setGeoSampleSessionItem(key, value) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch (error) {
    geoSampleSessionFallback[key] = value;
  }
}

function removeGeoSampleSessionItem(key) {
  try {
    window.sessionStorage.removeItem(key);
  } catch (error) {
    delete geoSampleSessionFallback[key];
  }
}

const GEOSAMPLE_API_URL =
  "https://script.google.com/macros/s/AKfycbzV1wLbJ3_Ffwy_Uw82c4F9HwgUVXi3Y-k-l3HuOhd13g06rdS9ixNnDWSkrDgJy5ea8Q/exec";

const GEOSAMPLE_SYNC_BATCH_SIZE = 25;

var offlineAuthToken =
  sessionStorage.getItem("geosampleOfflineToken") || "";
var currentOfflineUser = null;

let offlineDeviceStatus =
  localStorage.getItem("geosampleDeviceStatus") || "UNKNOWN";

let syncInProgress = false;


/* =====================================
   DEVICE IDENTIFICATION
===================================== */

function getOfflineDeviceID() {

  let deviceID = localStorage.getItem("geosampleDeviceID");

  if (!deviceID) {

    deviceID = "GS-" + (
      window.crypto && crypto.randomUUID
        ? crypto.randomUUID()
        : Date.now() + "-" + Math.random().toString(36).slice(2, 12)
    );

    localStorage.setItem("geosampleDeviceID", deviceID);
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

    console.log("GeoSample API HTTP status:", response.status);
    console.log("GeoSample API response URL:", response.url);

    const responseText = await response.text();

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
   AUTOMATIC DEVICE REGISTRATION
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
      deviceID: deviceID,
      deviceName: navigator.userAgent.substring(0, 100)
    }
  );

  offlineDeviceStatus = result.status || "UNKNOWN";

  localStorage.setItem(
    "geosampleDeviceStatus",
    offlineDeviceStatus
  );

  return result;
}


/* =====================================
   APPLICATION STARTUP
===================================== */

/* =====================================
   APPLICATION STARTUP
===================================== */

async function startGeoSampleApp() {

  console.log("GeoSample application startup started.");

  // Update connection status immediately
  updateConnectionStatus();

  // Register service worker
  registerServiceWorker();

  try {

    // Open existing local database
    await openDatabase();

    // Refresh dashboard
    await refreshDashboard();

    const sampleId = new URLSearchParams(
      window.location.search
    ).get("id");

    if (sampleId) {

      showPage("qr");
      return;

    }

    const savedUser = sessionStorage.getItem(
      "geosampleOfflineUser"
    );

    if (offlineAuthToken && savedUser) {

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

            console.error(
              "Device verification error:",
              error
            );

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

      showPage("login");

    }

  } catch (error) {

    console.error("GeoSample startup error:", error);

    const status = document.getElementById(
      "connectionStatus"
    );

    if (status) {
      status.textContent = navigator.onLine
        ? "ONLINE - Local database unavailable"
        : "OFFLINE - Local database unavailable";
    }

    const message = document.getElementById(
      "loginMessage"
    );

    if (message) {
      message.textContent =
        "Local database could not be opened. Please check your connection and try again.";
    }

  }

}

// Start application immediately
startGeoSampleApp();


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

  const message = document.getElementById("loginMessage");
  const button = document.getElementById("loginButton");

  const userID = document.getElementById("loginUserID").value.trim();
  const password = document.getElementById("loginPassword").value;

  message.textContent = "";
  button.disabled = true;
  button.textContent = "Signing in...";

  try {
    message.textContent = "Connecting to the online system...";

    const result = await geosampleApiRequest("login", {
      userID,
      password
    });

    message.textContent = "Online authentication successful. Checking device...";

    if (!result || result.role !== "Geologist") {
      throw new Error("Only Geologists can access offline registration.");
    }

    if (!result.token) {
      throw new Error("The online system did not return a login session.");
    }

    offlineAuthToken = result.token;

    currentOfflineUser = {
      userID: result.userID,
      firstName: result.firstName || "",
      surname: result.surname || "",
      role: result.role,
      displayName: `${result.firstName || ""} ${result.surname || ""}`.trim()
    };

    sessionStorage.setItem("geosampleOfflineToken", offlineAuthToken);
    sessionStorage.setItem(
      "geosampleOfflineUser",
      JSON.stringify(currentOfflineUser)
    );

    message.textContent = "Registering this phone...";

    const deviceResult = await registerCurrentOfflineDevice();

    document.getElementById("loginPassword").value = "";

    showPage("dashboard");
    updateLoggedInUser();
    updateDeviceStatusMessage(deviceResult);

    message.textContent = "";

    } catch (error) {
    console.error("Login error:", error);

    message.textContent =
      "Login process stopped: " +
      (error.stack || error.message || "Unknown error");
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

  sessionStorage.removeItem("geosampleOfflineToken");

  sessionStorage.removeItem("geosampleOfflineUser");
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
  const element = document.getElementById("connectionStatus");

  if (!element) {
    console.error("GeoSample: connectionStatus element not found.");
    return;
  }

  element.textContent = navigator.onLine
    ? "ONLINE - Local storage ready"
    : "OFFLINE - Working on this device";

  console.log("GeoSample connection status updated.");
}
/* =====================================
   PAGE NAVIGATION
===================================== */

function showPage(pageId) {

  const protectedPages = [
    "dashboard",
    "allocation",
    "registration",
    "custody",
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
    refreshDashboard();
  }

  if (pageId === "allocation") {
    loadAllocationModule();
  }

  if (pageId === "registration") {
    loadRegistrationModule();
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
   DASHBOARD
===================================== */

async function refreshDashboard() {

  const counts = await getDashboardCounts();

  const sampleCount =
    document.getElementById("sampleCount");

  const allocationCount =
    document.getElementById("allocationCount");

  const pendingCount =
    document.getElementById("pendingCount");

  const custodyCount =
    document.getElementById("custodyCount");

  const dashboardMessage =
    document.getElementById("dashboardMessage");

  if (sampleCount) {
    sampleCount.textContent = counts.samples;
  }

  if (allocationCount) {
    allocationCount.textContent = counts.allocations;
  }

  if (pendingCount) {
    pendingCount.textContent = counts.pending;
  }

  if (custodyCount) {
    custodyCount.textContent = counts.custody;
  }

  if (
    dashboardMessage &&
    !offlineAuthToken
  ) {
    dashboardMessage.textContent =
      "Local database is ready.";
  }
}


/* =====================================
   ONLINE OFFLINE ID ALLOCATIONS
===================================== */

async function loadAllocationModule() {

  const container =
    document.getElementById("allocationContent");

  container.innerHTML = `

    <h3>Retrieve Online Sample ID Allocations</h3>

    <p>
      Sample ID allocations are created by an Administrator
      in the main GeoSample online system.
    </p>

    <p id="allocationDeviceStatus"></p>

    <button type="button" id="retrieveAllocationsButton">
      Retrieve My Allocations
    </button>

    <p id="allocationMessage"></p>

    <hr>

    <h3>Allocations Stored on This Device</h3>

    <div id="allocationList"></div>
  `;

  const button =
    document.getElementById("retrieveAllocationsButton");

  button.addEventListener(
    "click",
    retrieveOnlineAllocations
  );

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

async function retrieveOnlineAllocations() {

  const message =
    document.getElementById("allocationMessage");

  const button =
    document.getElementById("retrieveAllocationsButton");

  if (!offlineAuthToken || !currentOfflineUser) {

    message.textContent =
      "Please log in again using your online GeoSample account.";

    return;
  }

  if (!navigator.onLine) {

    message.textContent =
      "Connect to the internet to retrieve your allocations.";

    return;
  }

  button.disabled = true;

  button.textContent = "Checking device approval...";

  try {

    const deviceID = getOfflineDeviceID();

    await geosampleApiRequest(
      "verifyDevice",
      {
        token: offlineAuthToken,
        deviceID
      }
    );

    offlineDeviceStatus = "Active";

    localStorage.setItem(
      "geosampleDeviceStatus",
      offlineDeviceStatus
    );

    button.textContent = "Retrieving allocations...";

    const allocationPackage =
      await geosampleApiRequest(
        "getAllocations",
        {
          token: offlineAuthToken,
          deviceID
        }
      );

    const onlineAllocations =
      Array.isArray(allocationPackage.allocations)
        ? allocationPackage.allocations
        : [];

    if (!onlineAllocations.length) {

      message.textContent =
        "Your device is approved, but no allocations have been assigned to you yet.";

      await displayAllocations();

      return;
    }

    for (const item of onlineAllocations) {

      const allocationId =
        String(item.allocationID || "").trim();

      if (!allocationId) continue;

      const existing =
        await getRecord("allocations", allocationId);

      const startNumber =
        Number(item.startNumber);

      const endNumber =
        Number(item.endNumber);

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

      const allocation = {

        allocationId,

        project: String(item.projectName || ""),

        prefix: String(item.prefix || "").toUpperCase(),

        digits: Number(item.digits),

        includeYear:
          item.includeYear === true ||
          String(item.includeYear).toLowerCase() === "true",

        numberingYear:
          Number(item.numberingYear) ||
          new Date().getFullYear(),

        startNumber,

        endNumber,

        nextNumber,

        allocatedTo:
          String(item.userID || currentOfflineUser.userID),

        geologistName:
          currentOfflineUser.displayName,

        deviceID:
          String(item.deviceID || deviceID),

        status:
          nextNumber > endNumber
            ? "COMPLETED"
            : "ACTIVE",

        source: "ONLINE",

        retrievedAt:
          allocationPackage.retrievedAt ||
          new Date().toISOString()
      };

      await saveRecord(
        "allocations",
        allocation
      );
    }

    message.textContent =
      "Your online allocations have been retrieved and saved on this device.";

    await displayAllocations();

    await loadRegistrationAllocations();

    await refreshDashboard();

  } catch (error) {

    console.error(
      "Allocation retrieval error:",
      error
    );

    message.textContent =
      error.message ||
      "Unable to retrieve allocations from the online system.";

  } finally {

    button.disabled = false;

    button.textContent = "Retrieve My Allocations";
  }
}


/* =====================================
   DISPLAY SAVED ONLINE ALLOCATIONS
===================================== */

async function displayAllocations() {

  const container =
    document.getElementById("allocationList");

  const allocations =
    await getAllRecords("allocations");

  const onlineAllocations =
    allocations.filter(
      item => item.source === "ONLINE"
    );

  if (!onlineAllocations.length) {

    container.innerHTML =
      "<p>No online allocations have been retrieved on this device yet.</p>";

    return;
  }

  container.innerHTML =
    onlineAllocations.map(item => {

      const remaining = Math.max(
        0,
        item.endNumber - item.nextNumber + 1
      );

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

        </div>
      `;

    }).join("");
}


/* =====================================
   SAMPLE REGISTRATION
===================================== */

async function loadRegistrationModule() {

  const container =
    document.getElementById("registrationContent");

  container.innerHTML = `

    <h3>Register Geological Sample</h3>

    <form id="sampleForm">

      <label>Project / Allocation</label>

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
        value="${escapeHTML(currentOfflineUser ? currentOfflineUser.displayName : "")}"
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

      <p>
        Enter GPS coordinates manually using your GPS device
        or another GPS application. This form does not request
        or capture your device location.
      </p>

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

      <p id="gpsMessage">
        Manual GPS entry is enabled.
      </p>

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
    .addEventListener(
      "change",
      prepareNextSampleId
    );

  document.getElementById("sampleForm")
    .addEventListener(
      "submit",
      saveOfflineSample
    );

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

    item.nextNumber <= item.endNumber
  );

  select.innerHTML =
    '<option value="">Select project</option>';

  active.forEach(item => {

    const option =
      document.createElement("option");

    option.value = item.allocationId;

    option.textContent =
      `${item.project} (${item.prefix}) - ` +
      `${item.endNumber - item.nextNumber + 1} IDs remaining`;

    select.appendChild(option);
  });

  if (!active.length) {

    select.innerHTML =
      '<option value="">No online allocations available. Retrieve them first.</option>';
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

    if (
      !allocation ||
      allocation.status !== "ACTIVE"
    ) {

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

    if (
      !Number.isFinite(accuracy) ||
      accuracy <= 0
    ) {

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

    // Use the full name of the Geologist logged in offline.
    const geologistName =
      currentOfflineUser
        ? currentOfflineUser.displayName
        : "";

    const registeredBy = geologistName;

    if (
      !sampleType ||
      !samplingSite ||
      !geologistName
    ) {

      message.textContent =
        "Complete all required sample details. Please log in again if your Geologist name is missing.";

      return;
    }

    const sample = {

      sampleId,

      allocationId,

      project: allocation.project,

      sampleType,

      samplingSite,

      registeredBy,

      // Explicitly save the leading Geologist's full name.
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

        <p>GPS: ${sample.latitude}, ${sample.longitude}</p>

        <p>GPS accuracy: ${sample.gpsAccuracy} metres</p>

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
   BUILD SAMPLE RECORD LINK
===================================== */

function buildSampleLink(sampleId) {

  const url = new URL(window.location.href);

  url.search = "";

  url.hash = "";

  url.searchParams.set("id", sampleId);

  return url.toString();
}


/* =====================================
   QR SAMPLE TRACKING
===================================== */

async function loadQRModule() {

  const container =
    document.getElementById("qrContent");

  container.innerHTML = `

    <h3>Find Geological Sample</h3>

    <p>
      Enter the Sample ID to retrieve its locally saved
      information and generate its QR code.
    </p>

    <form id="qrSearchForm">

      <label>Sample ID</label>

      <input
        type="text"
        id="qrSearchInput"
        placeholder="Enter Sample ID, e.g. TC-001"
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

  const scannedSampleId =
    new URLSearchParams(window.location.search).get("id");

  if (scannedSampleId) {

    document.getElementById("qrSearchInput").value =
      scannedSampleId;

    await findSampleForQR(scannedSampleId);
  }
}


/* =====================================
   FIND SAMPLE FOR QR
===================================== */

async function findSampleForQR(sampleId) {

  const message =
    document.getElementById("qrSearchMessage");

  const result =
    document.getElementById("qrSearchResult");

  result.innerHTML = "";

  if (!sampleId) {

    message.textContent =
      "Please enter a Sample ID.";

    return;
  }

  try {

    const sample =
      await getSampleById(sampleId);

    if (!sample) {

      message.textContent =
        "Sample not found on this device. This record may need to be synchronised or imported from its original device.";

      return;
    }

    message.textContent =
      "Sample found successfully.";

    renderSampleQR(
      sample,
      "qrSearchResult",
      true
    );

  } catch (error) {

    console.error(error);

    message.textContent =
      "Unable to search for this sample: " +
      error.message;
  }
}


/* =====================================
   GENERATE QR CODE
===================================== */

function renderSampleQR(
  sample,
  containerId,
  showPrintButton
) {

  const container =
    document.getElementById(containerId);

  if (!container) return;

  container.innerHTML = "";

  if (typeof QRCode === "undefined") {

    container.innerHTML = `
      <p>
        QR library is not available.
        Check that qrcode.min.js is loaded locally.
      </p>
    `;

    return;
  }

  const card =
    document.createElement("div");

  card.className = "stat-card";

  card.style.marginTop = "18px";

  card.style.padding = "20px";

  card.style.textAlign = "left";

  const heading =
    document.createElement("h3");

  heading.textContent =
    "Complete Geological Sample Record";

  const sampleId =
    document.createElement("h2");

  sampleId.textContent = sample.sampleId;

  sampleId.style.color = "#174d38";

  const qrHeading =
    document.createElement("p");

  qrHeading.textContent =
    "Scan this QR code to open the sample record.";

  const qrHolder =
    document.createElement("div");

  qrHolder.style.display = "flex";

  qrHolder.style.justifyContent = "center";

  qrHolder.style.margin = "18px auto";

  const details =
    document.createElement("div");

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

    [
      "GPS Accuracy",
      sample.gpsAccuracy
        ? sample.gpsAccuracy + " metres"
        : ""
    ],

    ["GPS Method", sample.gpsMethod],

    [
      "Sampling Date",
      sample.capturedAt
        ? new Date(sample.capturedAt).toLocaleString()
        : ""
    ],

    ["Geological Description", sample.geologicalDescription],

    ["Comments", sample.comments],

    ["Synchronisation Status", sample.syncStatus]
  ];

  fields.forEach(([label, value]) => {

    if (
      value !== undefined &&
      value !== null &&
      value !== ""
    ) {

      const paragraph =
        document.createElement("p");

      const strong =
        document.createElement("strong");

      strong.textContent = label + ": ";

      paragraph.appendChild(strong);

      paragraph.appendChild(
        document.createTextNode(String(value))
      );

      details.appendChild(paragraph);
    }
  });

  const linkLabel =
    document.createElement("p");

  linkLabel.textContent =
    "Sample record link:";

  linkLabel.style.fontWeight = "bold";

  const link =
    document.createElement("a");

  link.href =
    buildSampleLink(sample.sampleId);

  link.textContent = link.href;

  link.target = "_blank";

  link.rel = "noopener noreferrer";

  link.style.overflowWrap = "anywhere";

  card.appendChild(heading);

  card.appendChild(sampleId);

  card.appendChild(qrHeading);

  card.appendChild(qrHolder);

  card.appendChild(details);

  card.appendChild(linkLabel);

  card.appendChild(link);

  if (showPrintButton) {

    const printButton =
      document.createElement("button");

    printButton.type = "button";

    printButton.textContent =
      "Print QR Label";

    printButton.addEventListener("click", () => {

      printSampleQR(sample.sampleId);
    });

    card.appendChild(printButton);
  }

  container.appendChild(card);

  try {

    new QRCode(qrHolder, {

      text: buildSampleLink(sample.sampleId),

      width: 260,

      height: 260,

      colorDark: "#000000",

      colorLight: "#ffffff",

      correctLevel: QRCode.CorrectLevel.H
    });

  } catch (error) {

    console.error(error);

    qrHolder.innerHTML =
      "<p>Unable to generate this QR code.</p>";
  }
}


/* =====================================
   PRINT QR LABEL
===================================== */

async function printSampleQR(sampleId) {

  const printWindow =
    window.open("", "_blank");

  if (!printWindow) {

    alert("Please allow pop-ups to print QR labels.");

    return;
  }

  try {

    const sample =
      await getSampleById(sampleId);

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

    const temporaryQR =
      document.createElement("div");

    new QRCode(temporaryQR, {

      text: buildSampleLink(sample.sampleId),

      width: 400,

      height: 400,

      colorDark: "#000000",

      colorLight: "#ffffff",

      correctLevel: QRCode.CorrectLevel.H
    });

    const canvas =
      temporaryQR.querySelector("canvas");

    const image =
      temporaryQR.querySelector("img");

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

    const safeId =
      escapeHTML(sample.sampleId);

    const safeProject =
      escapeHTML(sample.project);

    const safeType =
      escapeHTML(sample.sampleType);

    const safeSite =
      escapeHTML(sample.samplingSite);

    const labelHTML = `

      <!DOCTYPE html>

      <html>

      <head>

        <meta charset="UTF-8">

        <title>GeoSample QR Label - ${safeId}</title>

        <style>

          * {
            box-sizing: border-box;
          }

          body {
            margin: 0;
            padding: 15px;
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

          h2 {
            margin: 0 0 5px;
            font-size: 15pt;
          }

          .sample-id {
            font-size: 18pt;
            font-weight: bold;
            margin: 8px 0;
          }

          .qr {
            width: 42mm;
            height: 42mm;
            display: block;
            margin: 8px auto;
          }

          .details {
            font-size: 9pt;
            line-height: 1.5;
            overflow-wrap: anywhere;
          }

          .brand {
            margin-top: 8px;
            font-size: 10pt;
            font-weight: bold;
          }

          .print-button {
            margin-top: 15px;
            padding: 10px 20px;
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

            .print-button {
              display: none;
            }
          }

        </style>

      </head>

      <body>

        <div class="label">

          <h2>GeoSample Identity 2.0</h2>

          <div class="sample-id">${safeId}</div>

          <img
            class="qr"
            src="${qrImage}"
            alt="Sample QR Code"
          >

          <div class="details">

            <strong>Project:</strong> ${safeProject}<br>

            <strong>Sample Type:</strong> ${safeType}<br>

            <strong>Sampling Site:</strong> ${safeSite}

          </div>

          <div class="brand">

            Protect and access your sample data easily and anywhere.

          </div>

          <button
            class="print-button"
            onclick="window.print()"
          >
            Print Label
          </button>

        </div>

      </body>

      </html>
    `;

    printWindow.document.open();

    printWindow.document.write(labelHTML);

    printWindow.document.close();

  } catch (error) {

    console.error(error);

    printWindow.close();

    alert(
      "Unable to prepare QR label: " + error.message
    );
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

    <h3>Offline Sample Synchronisation</h3>

    <p>
      Upload locally saved geological samples to the main
      GeoSample online system when an internet connection
      is available.
    </p>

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

    <h3>Sample Synchronisation Records</h3>

    <div id="syncSampleList"></div>

  `;

  document.getElementById("startSyncButton")
    .addEventListener(
      "click",
      synchronisePendingSamples
    );

  document.getElementById("refreshSyncButton")
    .addEventListener(
      "click",
      refreshSyncDisplay
    );

  await refreshSyncDisplay();
}


/* =====================================
   REFRESH SYNCHRONISATION DISPLAY
===================================== */

async function refreshSyncDisplay() {

  const samples =
    await getAllRecords("samples");

  const total =
    samples.length;

  const pending =
    samples.filter(
      item => item.syncStatus !== "SYNCED"
    );

  const completed =
    samples.filter(
      item => item.syncStatus === "SYNCED"
    );

  const failed =
    samples.filter(
      item =>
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

    return;
  }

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

    capturedAt: sample.capturedAt,

    samplingMethod: sample.samplingMethod || "",

    sampleColor: sample.sampleColour || "",

    description: sample.geologicalDescription || "",

    // Use the existing Registered By value.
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
      allSamples.filter(
        sample => sample.syncStatus !== "SYNCED"
      );

    if (!pendingSamples.length) {

      message.textContent =
        "There are no pending samples to synchronise.";

      return;
    }

    // Create and permanently save a syncKey for
    // every sample before attempting to upload it.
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

      // Persist the key before any network request.
      await saveRecord("samples", sample);

      preparedSamples.push(sample);
    }

    if (!preparedSamples.length) {

      message.textContent =
        "No valid pending samples were available for upload. Please check the sample records.";

      return;
    }

    // Group samples by their original online allocation.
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

      // Retrieve the local allocation.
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

      // Split each allocation into batches of no more than 25.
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

                String(
                  item.syncKey || ""
                ) === String(sample.syncKey) ||

                String(
                  item.sampleID || item.sampleId || ""
                ) === String(sample.sampleId)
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

    console.error(
      "Synchronisation error:",
      error
    );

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
