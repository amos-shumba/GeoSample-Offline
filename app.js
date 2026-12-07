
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
    console.error("Application initialisation failed:", error);

    document.getElementById("dashboardMessage").textContent =
      "Unable to initialise the local database. Please refresh the application.";
  }
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js")
      .then(() => {
        console.log("Offline support activated.");
      })
      .catch(error => {
        console.error("Offline support registration failed:", error);
      });
  }
}

function updateConnectionStatus() {
  const status = document.getElementById("connectionStatus");

  status.textContent = navigator.onLine
    ? "ONLINE - Local storage ready"
    : "OFFLINE - Working on this device";
}

window.addEventListener("online", updateConnectionStatus);
window.addEventListener("offline", updateConnectionStatus);

function showPage(pageId) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  const selectedPage = document.getElementById(pageId);

  if (selectedPage) {
    selectedPage.classList.add("active");
  }

  if (pageId === "dashboard") {
    refreshDashboard();
  }
}

async function refreshDashboard() {
  try {
    const counts = await getDashboardCounts();

    document.getElementById("sampleCount").textContent =
      counts.samples;

    document.getElementById("allocationCount").textContent =
      counts.allocations;

    document.getElementById("pendingCount").textContent =
      counts.pending;

    document.getElementById("custodyCount").textContent =
      counts.custody;

    document.getElementById("dashboardMessage").textContent =
      "Local database is ready.";
  } catch (error) {
    console.error("Dashboard update failed:", error);
  }
}
