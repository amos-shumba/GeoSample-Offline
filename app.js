
/* =====================================
   GEOSAMPLE ONLINE CONNECTION
===================================== */

const GEOSAMPLE_API_URL =
  "https://script.google.com/macros/s/AKfycbzV1wLbJ3_Ffwy_Uw82c4F9HwgUVXi3Y-k-l3HuOhd13g06rdS9ixNnDWSkrDgJy5ea8Q/exec";

let offlineAuthToken = sessionStorage.getItem("geosampleOfflineToken") || "";

let currentOfflineUser = null;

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
   ONLINE API REQUEST
===================================== */

async function geosampleApiRequest(action, data = {}) {
  if (!navigator.onLine) {
    throw new Error(
      "An internet connection is required for this operation."
    );
  }

  const response = await fetch(GEOSAMPLE_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8"
    },
    body: JSON.stringify({
      action,
      ...data
    })
  });

  if (!response.ok) {
    throw new Error("Unable to contact the GeoSample online system.");
  }

  const result = await response.json();

  if (!result.success) {
    throw new Error(
      result.message || "The online system rejected the request."
    );
  }

  return result.data;
}

document.addEventListener("DOMContentLoaded", async () => {
  try {
    await openDatabase();
    updateConnectionStatus();
    await refreshDashboard();

    const sampleId = new URLSearchParams(window.location.search).get("id");

    if (sampleId) {
      showPage("qr");
    } else {
      showPage("dashboard");
    }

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

/* =====================================
   CONNECTION STATUS
===================================== */

function updateConnectionStatus() {
  const element = document.getElementById("connectionStatus");

  if (element) {
    element.textContent = navigator.onLine
      ? "ONLINE - Local storage ready"
      : "OFFLINE - Working on this device";
  }
}

window.addEventListener("online", updateConnectionStatus);
window.addEventListener("offline", updateConnectionStatus);

/* =====================================
   PAGE NAVIGATION
===================================== */

function showPage(pageId) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  const page = document.getElementById(pageId);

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

  if (pageId === "qr") {
    loadQRModule().catch(error => {
      console.error("QR Module Error:", error);

      const container = document.getElementById("qrContent");

      if (container) {
        container.innerHTML =
          "<p>QR loading error: " + escapeHTML(error.message) + "</p>";
      }
    });
  }
}

/* =====================================
   DASHBOARD
===================================== */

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
        value="${new Date().getFullYear()}" required>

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

  const project =
    document.getElementById("projectName").value.trim();

  const prefix =
    document.getElementById("samplePrefix")
      .value.trim().toUpperCase();

  const digits =
    Number(document.getElementById("numberDigits").value);

  const startNumber =
    Number(document.getElementById("startNumber").value);

  const endNumber =
    Number(document.getElementById("endNumber").value);

  const includeYear =
    document.getElementById("includeYear").checked;

  const numberingYear =
    Number(document.getElementById("numberingYear").value);

  const allocatedTo =
    document.getElementById("allocatedTo").value.trim();

  const message =
    document.getElementById("allocationMessage");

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

  if (includeYear &&
      (!Number.isInteger(numberingYear) ||
       numberingYear < 2000 || numberingYear > 2100)) {
    message.textContent = "Please enter a valid numbering year.";
    return;
  }

  try {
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
      message.textContent =
        "This allocation overlaps an existing active range.";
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

    await saveRecord("allocations", allocation);

    message.textContent =
      "Allocation saved successfully on this device.";

    document.getElementById("allocationForm").reset();

    document.getElementById("numberingYear").value =
      new Date().getFullYear();

    await displayAllocations();
    await refreshDashboard();

  } catch (error) {
    console.error(error);
    message.textContent =
      "Unable to save allocation: " + error.message;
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
      <input id="generatedSampleId" readonly
        placeholder="Select project first">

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

      <hr>

      <h3>GPS Coordinates</h3>

      <p>
        Enter GPS coordinates manually using your GPS device
        or another GPS application. This form does not request
        or capture your device location.
      </p>

      <label>Latitude</label>
      <input id="gpsLatitude" type="number"
        step="any" placeholder="e.g. -13.9500" required>

      <label>Longitude</label>
      <input id="gpsLongitude" type="number"
        step="any" placeholder="e.g. 33.7833" required>

      <label>GPS Accuracy (metres)</label>
      <input id="gpsAccuracy" type="number"
        step="any" min="0.1" placeholder="e.g. 5" required>

      <p id="gpsMessage">
        Manual GPS entry is enabled.
      </p>

      <hr>

      <button type="submit">Save Sample Offline</button>

    </form>

    <p id="registrationMessage"></p>

    <div id="latestSampleQR"></div>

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

/* =====================================
   LOAD AVAILABLE ALLOCATIONS
===================================== */

async function loadRegistrationAllocations() {
  const select =
    document.getElementById("registrationAllocation");

  const allocations = await getAllRecords("allocations");

  const active = allocations.filter(item =>
    item.status === "ACTIVE" &&
    item.nextNumber <= item.endNumber
  );

  select.innerHTML =
    '<option value="">Select project</option>';

  active.forEach(item => {
    const option = document.createElement("option");

    option.value = item.allocationId;

    option.textContent =
      `${item.project} (${item.prefix}) - ` +
      `${item.endNumber - item.nextNumber + 1} IDs remaining`;

    select.appendChild(option);
  });

  if (!active.length) {
    select.innerHTML =
      '<option value="">No active allocations available</option>';
  }
}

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

  let sampleId = `${allocation.prefix}-${number}`;

  if (allocation.includeYear) {
    sampleId += `/${allocation.numberingYear}`;
  }

  document.getElementById("generatedSampleId").value = sampleId;
}

/* =====================================
   SAVE GEOLOGICAL SAMPLE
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

    const expectedNumber = allocation.nextNumber;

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

    if (latitudeText === "" ||
        longitudeText === "" ||
        accuracyText === "") {
      message.textContent =
        "Please provide latitude, longitude and GPS accuracy.";
      return;
    }

    const latitude = Number(latitudeText);
    const longitude = Number(longitudeText);
    const accuracy = Number(accuracyText);

    if (!Number.isFinite(latitude) ||
        latitude < -90 || latitude > 90) {
      message.textContent =
        "Invalid latitude. Latitude must be between -90 and 90.";
      return;
    }

    if (!Number.isFinite(longitude) ||
        longitude < -180 || longitude > 180) {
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

    const registeredBy =
      document.getElementById("registeredBy").value.trim();

    if (!sampleType || !samplingSite || !registeredBy) {
      message.textContent =
        "Complete all required sample details.";
      return;
    }

    const sample = {
      sampleId,
      allocationId,
      project: allocation.project,
      sampleType,
      samplingSite,
      registeredBy,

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

    const existingSample = await getSampleById(sampleId);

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
        const currentAllocation = allocationRequest.result;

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
    document.getElementById("generatedSampleId").value = "";

    await loadRegistrationAllocations();
    await loadRegisteredSamples();
    await refreshDashboard();

    renderSampleQR(sample, "latestSampleQR", true);

  } catch (error) {
    console.error(error);

    message.textContent =
      error.message ||
      "Unable to save sample. Please check the details and try again.";
  }
}

/* =====================================
   DISPLAY REGISTERED SAMPLES
===================================== */

async function loadRegisteredSamples() {
  const container =
    document.getElementById("registeredSampleList");

  const samples = await getAllRecords("samples");

  if (!samples.length) {
    container.innerHTML =
      "<p>No samples registered yet.</p>";
    return;
  }

  container.innerHTML = samples.slice().reverse().map(sample => `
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

      <button type="button"
        class="print-existing-qr"
        data-sample-id="${escapeHTML(sample.sampleId)}">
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
  const container = document.getElementById("qrContent");

  container.innerHTML = `
    <h3>Find Geological Sample</h3>

    <p>
      Enter the Sample ID to retrieve its complete locally
      saved information and generate its QR code.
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

  // Automatically search when opened from a scanned QR code.
  const scannedSampleId =
    new URLSearchParams(window.location.search).get("id");

  if (scannedSampleId) {
    document.getElementById("qrSearchInput").value =
      scannedSampleId;

    await findSampleForQR(scannedSampleId);
  }
}

async function findSampleForQR(sampleId) {
  const message =
    document.getElementById("qrSearchMessage");

  const result =
    document.getElementById("qrSearchResult");

  result.innerHTML = "";

  if (!sampleId) {
    message.textContent = "Please enter a Sample ID.";
    return;
  }

  try {
    const sample = await getSampleById(sampleId);

    if (!sample) {
      message.textContent =
        "Sample not found on this device. This record may need to be synchronised or imported from its original device.";
      return;
    }

    message.textContent =
      "Sample found successfully.";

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
    container.innerHTML = `
      <p>
        QR library is not available. Check that qrcode.min.js
        is loaded locally.
      </p>
    `;
    return;
  }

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
    "Scan this QR code to open the sample record.";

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
  linkLabel.textContent = "Sample record link:";
  linkLabel.style.fontWeight = "bold";

  const link = document.createElement("a");
  link.href = buildSampleLink(sample.sampleId);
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
      text: buildSampleLink(sample.sampleId),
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
    const safeType = escapeHTML(sample.sampleType);
    const safeSite = escapeHTML(sample.samplingSite);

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

          <img class="qr" src="${qrImage}" alt="Sample QR Code">

          <div class="details">
            <strong>Project:</strong> ${safeProject}<br>
            <strong>Sample Type:</strong> ${safeType}<br>
            <strong>Sampling Site:</strong> ${safeSite}
          </div>

          <div class="brand">
            Protect and access your sample data easily and anywhere.
          </div>

          <button class="print-button" onclick="window.print()">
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

    alert("Unable to prepare QR label: " + error.message);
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
