
document.addEventListener("DOMContentLoaded", async () => {
  try {
    await openDatabase();
    updateConnectionStatus();
    await refreshDashboard();
    showPage("dashboard");
    registerServiceWorker();
  } catch (error) {
    console.error(error);
    alert("Unable to initialise GeoSample database.");
  }
});

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js")
      .catch(error => console.error(error));
  }
}

function updateConnectionStatus() {
  document.getElementById("connectionStatus").textContent =
    navigator.onLine
      ? "ONLINE - Local storage ready"
      : "OFFLINE - Working on this device";
}

window.addEventListener("online", updateConnectionStatus);
window.addEventListener("offline", updateConnectionStatus);

function showPage(pageId) {
  document.querySelectorAll(".page").forEach(page =>
    page.classList.remove("active")
  );

  const page = document.getElementById(pageId);
  if (page) page.classList.add("active");

  if (pageId === "dashboard") refreshDashboard();
  if (pageId === "allocation") loadAllocationModule();
  if (pageId === "registration") loadRegistrationModule();
}

async function refreshDashboard() {
  const counts = await getDashboardCounts();

  document.getElementById("sampleCount").textContent = counts.samples;
  document.getElementById("allocationCount").textContent = counts.allocations;
  document.getElementById("pendingCount").textContent = counts.pending;
  document.getElementById("custodyCount").textContent = counts.custody;

  document.getElementById("dashboardMessage").textContent =
    "Local database is ready.";
}

/* =====================================
   OFFLINE ID ALLOCATION
===================================== */

async function loadAllocationModule() {
  const container = document.getElementById("allocationContent");

  container.innerHTML = `
    <h3>Create Sample ID Allocation</h3>

    <form id="allocationForm">
      <label>Project Name</label>
      <input id="projectName" required>

      <label>Sample ID Prefix</label>
      <input id="samplePrefix" maxlength="10" required>

      <label>Number of Digits</label>
      <select id="numberDigits">
        <option value="3">3 digits</option>
        <option value="4">4 digits</option>
        <option value="5">5 digits</option>
        <option value="6">6 digits</option>
      </select>

      <label>Starting Number</label>
      <input type="number" id="startNumber" min="1" required>

      <label>Ending Number</label>
      <input type="number" id="endNumber" min="1" required>

      <label>
        <input type="checkbox" id="includeYear">
        Include year in Sample ID
      </label>

      <label>Numbering Year</label>
      <input type="number" id="numberingYear"
        value="${new Date().getFullYear()}">

      <label>Allocated To</label>
      <input id="allocatedTo" required>

      <button type="submit">Save Offline Allocation</button>
    </form>

    <p id="allocationMessage"></p>
    <hr>
    <h3>Saved Allocations</h3>
    <div id="allocationList"></div>
  `;

  document.getElementById("allocationForm")
    .addEventListener("submit", saveOfflineAllocation);

  await displayAllocations();
}

async function saveOfflineAllocation(event) {
  event.preventDefault();

  const project = document.getElementById("projectName").value.trim();
  const prefix = document.getElementById("samplePrefix")
    .value.trim().toUpperCase();
  const digits = Number(document.getElementById("numberDigits").value);
  const startNumber = Number(document.getElementById("startNumber").value);
  const endNumber = Number(document.getElementById("endNumber").value);
  const includeYear = document.getElementById("includeYear").checked;
  const numberingYear = Number(document.getElementById("numberingYear").value);
  const allocatedTo = document.getElementById("allocatedTo").value.trim();

  const message = document.getElementById("allocationMessage");

  if (!project || !prefix || !allocatedTo ||
      !/^[A-Z0-9]+$/.test(prefix)) {
    message.textContent = "Please enter valid allocation details.";
    return;
  }

  if (!Number.isInteger(startNumber) ||
      !Number.isInteger(endNumber) ||
      startNumber < 1 ||
      endNumber < startNumber ||
      endNumber > (10 ** digits) - 1) {
    message.textContent = "Please enter a valid numbering range.";
    return;
  }

  const existing = await getAllRecords("allocations");

  const overlap = existing.some(item =>
    item.status === "ACTIVE" &&
    item.project.toLowerCase() === project.toLowerCase() &&
    item.prefix === prefix &&
    item.includeYear === includeYear &&
    (!includeYear || item.numberingYear === numberingYear) &&
    startNumber <= item.endNumber &&
    endNumber >= item.startNumber
  );

  if (overlap) {
    message.textContent = "This allocation overlaps an existing active range.";
    return;
  }

  const allocation = {
    allocationId: "ALLOC-" + Date.now(),
    project,
    prefix,
    digits,
    startNumber,
    endNumber,
    includeYear,
    numberingYear,
    nextNumber: startNumber,
    allocatedTo,
    status: "ACTIVE",
    createdAt: new Date().toISOString()
  };

  try {
    await saveRecord("allocations", allocation);
    message.textContent = "Allocation saved successfully on this device.";

    document.getElementById("allocationForm").reset();
    document.getElementById("numberingYear").value =
      new Date().getFullYear();

    await displayAllocations();
    await refreshDashboard();
  } catch (error) {
    console.error(error);
    message.textContent = "Unable to save allocation.";
  }
}

async function displayAllocations() {
  const container = document.getElementById("allocationList");
  const allocations = await getAllRecords("allocations");

  if (!allocations.length) {
    container.innerHTML = "<p>No allocations created yet.</p>";
    return;
  }

  container.innerHTML = allocations.map(item => `
    <div class="stat-card" style="margin-bottom:12px;">
      <strong>${escapeHTML(item.project)}</strong>
      <p>Prefix: ${escapeHTML(item.prefix)}</p>
      <p>Range: ${item.startNumber} - ${item.endNumber}</p>
      <p>Allocated to: ${escapeHTML(item.allocatedTo)}</p>
      <p>Remaining: ${Math.max(0, item.endNumber - item.nextNumber + 1)}</p>
      <p>Status: ${escapeHTML(item.status)}</p>
    </div>
  `).join("");
}

/* =====================================
   SAMPLE REGISTRATION
===================================== */

async function loadRegistrationModule() {
  const container = document.getElementById("registrationContent");

  container.innerHTML = `
    <h3>Register Geological Sample</h3>

    <form id="sampleForm">

      <label>Project / Allocation</label>
      <select id="registrationAllocation" required>
        <option value="">Loading projects...</option>
      </select>

      <label>Sample ID</label>
      <input id="generatedSampleId" readonly placeholder="Select project first">

      <label>Sample Type</label>
      <select id="sampleType" required>
        <option value="">Select sample type</option>
        <option>Soil Sample</option>
        <option>Rock Sample</option>
      </select>

      <label>Sampling Site</label>
      <input id="samplingSite" required>

      <label>Registered By / Geologist</label>
      <input id="registeredBy" required>

      <label>Sampling Method</label>
      <input id="samplingMethod">

      <label>Sample Colour</label>
      <input id="sampleColour">

      <label>Geological Description / Observations</label>
      <textarea id="geologicalDescription" rows="4"></textarea>

      <label>Comments</label>
      <textarea id="sampleComments" rows="3"></textarea>

      <h3>GPS Coordinates</h3>

      <button type="button" onclick="captureGPS()">
        Capture GPS Location
      </button>

      <label>Latitude</label>
      <input id="gpsLatitude" readonly>

      <label>Longitude</label>
      <input id="gpsLongitude" readonly>

      <label>GPS Accuracy (metres)</label>
      <input id="gpsAccuracy" readonly>

      <p id="gpsMessage"></p>

      <button type="submit">Save Sample Offline</button>

    </form>

    <p id="registrationMessage"></p>

    <hr>
    <h3>Registered Samples</h3>
    <div id="registeredSampleList"></div>
  `;

  document.getElementById("registrationAllocation")
    .addEventListener("change", prepareNextSampleId);

  document.getElementById("sampleForm")
    .addEventListener("submit", saveOfflineSample);

  await loadRegistrationAllocations();
  await loadRegisteredSamples();
}

async function loadRegistrationAllocations() {
  const select = document.getElementById("registrationAllocation");
  const allocations = await getAllRecords("allocations");

  const active = allocations.filter(item =>
    item.status === "ACTIVE" &&
    item.nextNumber <= item.endNumber
  );

  select.innerHTML = '<option value="">Select project</option>';

  active.forEach(item => {
    const option = document.createElement("option");
    option.value = item.allocationId;
    option.textContent =
      `${item.project} (${item.prefix}) - ${item.endNumber - item.nextNumber + 1} IDs remaining`;
    select.appendChild(option);
  });

  if (!active.length) {
    select.innerHTML = '<option value="">No active allocations available</option>';
  }
}

async function prepareNextSampleId() {
  const allocationId =
    document.getElementById("registrationAllocation").value;

  const allocation = await getRecord("allocations", allocationId);

  if (!allocation) return;

  const number = String(allocation.nextNumber)
    .padStart(allocation.digits, "0");

  let sampleId = `${allocation.prefix}-${number}`;

  if (allocation.includeYear) {
    sampleId += `/${allocation.numberingYear}`;
  }

  document.getElementById("generatedSampleId").value = sampleId;
}

function captureGPS() {
  const message = document.getElementById("gpsMessage");

  if (!navigator.geolocation) {
    message.textContent = "GPS is not supported by this device.";
    return;
  }

  message.textContent = "Capturing GPS location...";

  navigator.geolocation.getCurrentPosition(
    position => {
      document.getElementById("gpsLatitude").value =
        position.coords.latitude;

      document.getElementById("gpsLongitude").value =
        position.coords.longitude;

      document.getElementById("gpsAccuracy").value =
        position.coords.accuracy;

      message.textContent =
        `GPS captured. Accuracy: ${Math.round(position.coords.accuracy)} metres.`;
    },
    error => {
      message.textContent =
        "GPS capture failed: " + error.message;
    },
    {
      enableHighAccuracy: true,
      timeout: 120000,
      maximumAge: 0
    }
  );
}

async function saveOfflineSample(event) {
  event.preventDefault();

  const message = document.getElementById("registrationMessage");

  const allocationId =
    document.getElementById("registrationAllocation").value;

  const allocation = await getRecord("allocations", allocationId);

  if (!allocation || allocation.status !== "ACTIVE") {
    message.textContent = "Please select a valid active allocation.";
    return;
  }

  if (allocation.nextNumber > allocation.endNumber) {
    message.textContent = "This allocation has no remaining Sample IDs.";
    return;
  }

  const expectedNumber = String(allocation.nextNumber)
    .padStart(allocation.digits, "0");

  let expectedId = `${allocation.prefix}-${expectedNumber}`;

  if (allocation.includeYear) {
    expectedId += `/${allocation.numberingYear}`;
  }

  const sampleId =
    document.getElementById("generatedSampleId").value;

  if (sampleId !== expectedId) {
    message.textContent =
      "Sample ID has changed. Please reselect the allocation.";
    return;
  }

  const latitude = document.getElementById("gpsLatitude").value;
  const longitude = document.getElementById("gpsLongitude").value;
  const accuracy = document.getElementById("gpsAccuracy").value;

  if (!latitude || !longitude || !accuracy) {
    message.textContent = "Please capture the GPS location before saving.";
    return;
  }

  if (Number(accuracy) > 10) {
    message.textContent =
      "GPS accuracy is greater than 10 metres. Please capture a better location.";
    return;
  }

  const sample = {
    sampleId,
    allocationId,
    project: allocation.project,
    sampleType: document.getElementById("sampleType").value,
    samplingSite: document.getElementById("samplingSite").value.trim(),
    registeredBy: document.getElementById("registeredBy").value.trim(),
    samplingMethod: document.getElementById("samplingMethod").value.trim(),
    sampleColour: document.getElementById("sampleColour").value.trim(),
    geologicalDescription:
      document.getElementById("geologicalDescription").value.trim(),
    comments: document.getElementById("sampleComments").value.trim(),
    latitude: Number(latitude),
    longitude: Number(longitude),
    gpsAccuracy: Number(accuracy),
    capturedAt: new Date().toISOString(),
    syncStatus: "PENDING",
    syncAttempts: 0
  };

  if (!sample.sampleType || !sample.samplingSite || !sample.registeredBy) {
    message.textContent = "Complete all required sample details.";
    return;
  }

  const existingSample = await getSampleById(sampleId);

  if (existingSample) {
    message.textContent = "This Sample ID has already been registered.";
    return;
  }

  try {
    const db = await openDatabase();

    await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        ["samples", "allocations"],
        "readwrite"
      );

      const sampleStore = transaction.objectStore("samples");
      const allocationStore = transaction.objectStore("allocations");

      sampleStore.add(sample);

      allocation.nextNumber += 1;
      allocationStore.put(allocation);

      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });

    message.textContent =
      `Sample ${sampleId} saved successfully on this device.`;

    document.getElementById("sampleForm").reset();
    document.getElementById("generatedSampleId").value = "";

    await loadRegistrationAllocations();
    await loadRegisteredSamples();
    await refreshDashboard();

  } catch (error) {
    console.error(error);
    message.textContent =
      "Unable to save sample. Please check the Sample ID and try again.";
  }
}

async function loadRegisteredSamples() {
  const container = document.getElementById("registeredSampleList");
  const samples = await getAllRecords("samples");

  if (!samples.length) {
    container.innerHTML = "<p>No samples registered yet.</p>";
    return;
  }

  container.innerHTML = samples.slice().reverse().map(sample => `
    <div class="stat-card" style="margin-bottom:12px;">
      <strong>${escapeHTML(sample.sampleId)}</strong>
      <p>Project: ${escapeHTML(sample.project)}</p>
      <p>Type: ${escapeHTML(sample.sampleType)}</p>
      <p>Site: ${escapeHTML(sample.samplingSite)}</p>
      <p>Registered by: ${escapeHTML(sample.registeredBy)}</p>
      <p>Status: ${escapeHTML(sample.syncStatus)}</p>
      <p>GPS: ${sample.latitude}, ${sample.longitude}</p>
    </div>
  `).join("");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}
