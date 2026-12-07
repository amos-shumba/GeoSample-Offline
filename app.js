
document.addEventListener("DOMContentLoaded", async function () {
  await initialiseApplication();
});

async function initialiseApplication() {
  try {
    await openDatabase();
    updateConnectionStatus();
    await refreshDashboard();
    showPage("dashboard");
    registerServiceWorker();
  } catch (error) {
    console.error(error);
    document.getElementById("dashboardMessage").textContent =
      "Unable to initialise the local database.";
  }
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js")
      .catch(error => console.error("Service worker:", error));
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
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  const page = document.getElementById(pageId);

  if (page) page.classList.add("active");

  if (pageId === "dashboard") refreshDashboard();
  if (pageId === "allocation") loadAllocationModule();
}

async function refreshDashboard() {
  try {
    const counts = await getDashboardCounts();

    document.getElementById("sampleCount").textContent = counts.samples;
    document.getElementById("allocationCount").textContent = counts.allocations;
    document.getElementById("pendingCount").textContent = counts.pending;
    document.getElementById("custodyCount").textContent = counts.custody;

    document.getElementById("dashboardMessage").textContent =
      "Local database is ready.";
  } catch (error) {
    console.error(error);
  }
}

/* =================================
   OFFLINE ID ALLOCATION
================================= */

async function loadAllocationModule() {
  const container = document.getElementById("allocationContent");

  container.innerHTML = `
    <h3>Create Sample ID Allocation</h3>

    <form id="allocationForm">

      <label>Project Name</label>
      <input type="text" id="projectName" required
        placeholder="Enter project name">

      <label>Sample ID Prefix</label>
      <input type="text" id="samplePrefix" required
        placeholder="Example: TC" maxlength="10">

      <label>Number of Digits</label>
      <select id="numberDigits">
        <option value="3">3 digits (001)</option>
        <option value="4">4 digits (0001)</option>
        <option value="5">5 digits (00001)</option>
        <option value="6">6 digits (000001)</option>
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

      <label>Allocated To (Geologist)</label>
      <input type="text" id="allocatedTo" required
        placeholder="Enter geologist name or user ID">

      <button type="submit">Save Offline Allocation</button>

    </form>

    <p id="allocationMessage"></p>

    <hr>

    <h3>Saved Allocations</h3>
    <div id="allocationList">Loading allocations...</div>
  `;

  document.getElementById("allocationForm")
    .addEventListener("submit", saveOfflineAllocation);

  await displayAllocations();
}

async function saveOfflineAllocation(event) {
  event.preventDefault();

  const project = document.getElementById("projectName").value.trim();
  const prefix = document.getElementById("samplePrefix").value
    .trim().toUpperCase();

  const digits = Number(document.getElementById("numberDigits").value);
  const startNumber = Number(document.getElementById("startNumber").value);
  const endNumber = Number(document.getElementById("endNumber").value);

  const includeYear = document.getElementById("includeYear").checked;
  const numberingYear = Number(document.getElementById("numberingYear").value);
  const allocatedTo = document.getElementById("allocatedTo").value.trim();

  const message = document.getElementById("allocationMessage");

  if (!project || !prefix || !allocatedTo) {
    message.textContent = "Please complete all required fields.";
    return;
  }

  if (!/^[A-Z0-9]+$/.test(prefix)) {
    message.textContent = "Prefix must contain only letters and numbers.";
    return;
  }

  if (
    !Number.isInteger(startNumber) ||
    !Number.isInteger(endNumber) ||
    startNumber < 1 ||
    endNumber < startNumber
  ) {
    message.textContent = "Please enter a valid starting and ending range.";
    return;
  }

  if (endNumber > (10 ** digits) - 1) {
    message.textContent = "The ending number exceeds the selected digit limit.";
    return;
  }

  if (includeYear && !Number.isInteger(numberingYear)) {
    message.textContent = "Please enter a valid numbering year.";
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
    message.textContent =
      "This range overlaps an existing active allocation for this project.";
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
    message.textContent = "Unable to save allocation. Please try again.";
  }
}

async function displayAllocations() {
  const container = document.getElementById("allocationList");
  const allocations = await getAllRecords("allocations");

  if (allocations.length === 0) {
    container.innerHTML = "<p>No allocations have been created yet.</p>";
    return;
  }

  container.innerHTML = allocations.map(item => {
    const remaining = Math.max(
      0,
      item.endNumber - item.nextNumber + 1
    );

    return `
      <div class="stat-card" style="margin-bottom:12px;">
        <strong>${escapeHTML(item.project)}</strong>
        <p>Prefix: ${escapeHTML(item.prefix)}</p>
        <p>Range: ${item.startNumber} - ${item.endNumber}</p>
        <p>Allocated to: ${escapeHTML(item.allocatedTo)}</p>
        <p>Remaining IDs: ${remaining}</p>
        <p>Status: ${escapeHTML(item.status)}</p>
      </div>
    `;
  }).join("");
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}
