import { connectFirebase, isFirebaseConfigured, refreshFirebase } from "./firebase-service.js";
import { statusValues } from "./firebase-config.js";

const numberFormat = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const elements = {
  connection: document.querySelector("#connection-indicator"),
  connectionLabel: document.querySelector("#connection-label"),
  waitingBanner: document.querySelector("#waiting-banner"),
  waitingTitle: document.querySelector("#waiting-title"),
  waitingDetail: document.querySelector("#waiting-detail"),
  waitingTag: document.querySelector("#waiting-tag"),
  lastUpdated: document.querySelector("#last-updated"),
  detectionPanel: document.querySelector("#detection-panel"),
  detectionState: document.querySelector("#detection-state"),
  detectionDescription: document.querySelector("#detection-description"),
  historyBody: document.querySelector("#history-body"),
  recordCount: document.querySelector("#record-count"),
  chartEmpty: document.querySelector("#chart-empty"),
  chartCanvas: document.querySelector("#flow-chart"),
  chartRange: document.querySelector("#chart-range"),
  refreshButton: document.querySelector("#refresh-button"),
  historyFilter: document.querySelector("#history-filter"),
  filterFrom: document.querySelector("#filter-from"),
  filterTo: document.querySelector("#filter-to"),
  resetFilter: document.querySelector("#reset-filter"),
  exportButton: document.querySelector("#export-button"),
};

let currentMeasurement = null;
let measurements = [];
let flowChart = null;
let filteredMeasurements = [];

function formatNumber(value) {
  return value === null || value === undefined ? "—" : numberFormat.format(value);
}

function formatTimestamp(timestamp) {
  if (timestamp === null || timestamp === undefined) return "Waktu tidak tersedia";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(timestamp));
}

function setValue(name, value) {
  const target = document.querySelector(`[data-value="${name}"]`);
  if (target) target.textContent = formatNumber(value);
}

function renderCurrent(measurement) {
  currentMeasurement = measurement;
  const branches = measurement?.branches ?? [null, null, null, null];
  setValue("master", measurement?.master);
  branches.forEach((value, index) => setValue(`branch-${index + 1}`, value));
  setValue("total-branches", measurement?.totalBranches);
  setValue("delta", measurement?.delta);
  setValue("threshold", measurement?.threshold);
  renderDetection(measurement?.status ?? "");

  if (measurement) {
    elements.waitingBanner.dataset.state = "received";
    elements.waitingTitle.textContent = "Data pengukuran diterima";
    elements.waitingDetail.textContent = "Pembacaan sensor dan keputusan deteksi berasal dari Firebase.";
    elements.waitingTag.textContent = "DATA TERBARU";
    elements.lastUpdated.textContent = formatTimestamp(measurement.timestamp);
  } else {
    elements.waitingBanner.dataset.state = "waiting";
    elements.waitingTitle.textContent = "Menunggu data dari ESP32";
    elements.waitingDetail.textContent = "Data pengukuran akan tampil setelah perangkat mengirimkan pembacaan ke Firebase.";
    elements.waitingTag.textContent = "BELUM ADA DATA";
    elements.lastUpdated.textContent = "Belum ada data";
  }

  if (measurement?.timestamp !== null && measurement?.timestamp !== undefined) {
    const existingIndex = measurements.findIndex((item) => item.id === measurement.id || item.timestamp === measurement.timestamp);
    if (existingIndex >= 0) measurements[existingIndex] = measurement;
    else measurements.push(measurement);
    measurements.sort((left, right) => left.timestamp - right.timestamp);
    applyFilters();
    renderChart();
  }
}

function renderDetection(status) {
  let state = "waiting";
  let label = "MENUNGGU DATA";
  let description = "Status akan mengikuti hasil keputusan yang diterima dari ESP32.";

  if (status === statusValues.normal) {
    state = "normal";
    label = "NORMAL";
    description = "Keputusan status diterima dari ESP32.";
  } else if (status === statusValues.leak) {
    state = "leak";
    label = "INDIKASI KEBOCORAN";
    description = "Keputusan status diterima dari ESP32.";
  } else if (status) {
    state = "unknown";
    label = status;
    description = "Nilai status diterima dari ESP32; sesuaikan label status pada konfigurasi.";
  }

  elements.detectionPanel.dataset.state = state;
  elements.detectionState.textContent = label;
  elements.detectionDescription.textContent = description;
}

function statusClass(status) {
  if (status === statusValues.normal) return "normal";
  if (status === statusValues.leak) return "leak";
  return "";
}

function applyFilters() {
  const from = elements.filterFrom.value ? new Date(elements.filterFrom.value).getTime() : -Infinity;
  const to = elements.filterTo.value ? new Date(elements.filterTo.value).getTime() : Infinity;
  filteredMeasurements = measurements.filter((item) => {
    if (item.timestamp === null) return from === -Infinity && to === Infinity;
    return item.timestamp >= from && item.timestamp <= to;
  });
  renderHistory();
}

function renderHistory() {
  elements.recordCount.textContent = `${filteredMeasurements.length} pengukuran`;
  elements.exportButton.disabled = filteredMeasurements.length === 0;
  if (!filteredMeasurements.length) {
    elements.historyBody.innerHTML = '<tr class="empty-row"><td colspan="6"><span class="table-empty-icon"><i data-lucide="inbox"></i></span><strong>Menunggu data dari ESP32</strong><small>Riwayat akan muncul setelah pengukuran pertama diterima.</small></td></tr>';
    refreshIcons();
    return;
  }

  elements.historyBody.innerHTML = filteredMeasurements.slice().reverse().map((item) => {
    const badgeClass = statusClass(item.status);
    const statusText = item.status || "Tidak tersedia";
    return `<tr><td>${escapeHtml(formatTimestamp(item.timestamp))}</td><td>${formatNumber(item.master)} L/menit</td><td>${formatNumber(item.totalBranches)} L/menit</td><td>${formatNumber(item.delta)} L/menit</td><td>${formatNumber(item.threshold)} L/menit</td><td><span class="status-badge ${badgeClass}">${escapeHtml(statusText)}</span></td></tr>`;
  }).join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function renderChart() {
  const limit = Number(elements.chartRange.value);
  const chartData = measurements.filter((item) => item.timestamp !== null).slice(-limit);
  elements.chartEmpty.hidden = chartData.length > 0;

  if (typeof Chart === "undefined") return;
  const labels = chartData.map((item) => new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(item.timestamp)));
  const datasets = [
    { label: "Debit Master", data: chartData.map((item) => item.master), borderColor: "#1681ac", backgroundColor: "#1681ac", pointRadius: 2, borderWidth: 2, tension: 0.28 },
    { label: "Total Debit Cabang", data: chartData.map((item) => item.totalBranches), borderColor: "#36a17b", backgroundColor: "#36a17b", pointRadius: 2, borderWidth: 2, tension: 0.28 },
    { label: "Selisih Debit (ΔQ)", data: chartData.map((item) => item.delta), borderColor: "#df9b4a", backgroundColor: "#df9b4a", pointRadius: 2, borderWidth: 2, tension: 0.28 },
  ];

  if (flowChart) {
    flowChart.data.labels = labels;
    flowChart.data.datasets = datasets;
    flowChart.update("none");
    return;
  }

  flowChart = new Chart(elements.chartCanvas, {
    type: "line",
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { intersect: false, mode: "index" },
      plugins: { legend: { display: false }, tooltip: { backgroundColor: "#17384d", padding: 10, titleFont: { family: "DM Sans" }, bodyFont: { family: "DM Sans" } } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: "#82939e", maxTicksLimit: 8, maxRotation: 0, font: { family: "DM Sans", size: 9 } } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: "#edf1f3" }, ticks: { color: "#82939e", font: { family: "DM Sans", size: 9 } }, title: { display: true, text: "L/menit", color: "#82939e", font: { family: "DM Sans", size: 9 } } },
      },
    },
  });
}

function updateHistory(records) {
  measurements = records.filter((item) => item.timestamp !== null).sort((a, b) => a.timestamp - b.timestamp);
  if (currentMeasurement && !measurements.some((item) => item.id === currentMeasurement.id || item.timestamp === currentMeasurement.timestamp)) {
    measurements.push(currentMeasurement);
    measurements.sort((a, b) => a.timestamp - b.timestamp);
  }
  applyFilters();
  renderChart();
}

function updateConnection({ state, configured, message }) {
  elements.connection.dataset.state = state;
  if (!configured) {
    elements.connectionLabel.textContent = "Belum dikonfigurasi";
    elements.waitingDetail.textContent = "Firebase belum dikonfigurasi. Menunggu data dari ESP32.";
    return;
  }
  if (state === "connected") {
    elements.connectionLabel.textContent = "Firebase terhubung";
    elements.waitingDetail.textContent = "Data pengukuran akan tampil setelah perangkat mengirimkan pembacaan ke Firebase.";
  } else if (state === "error") {
    elements.connectionLabel.textContent = "Koneksi bermasalah";
    elements.waitingTitle.textContent = "Menunggu data dari ESP32";
    elements.waitingDetail.textContent = message || "Tidak dapat terhubung ke Firebase.";
  } else {
    elements.connectionLabel.textContent = "Menunggu koneksi";
  }
}

function refreshIcons() {
  window.lucide?.createIcons();
}

async function refreshData() {
  elements.refreshButton.classList.add("is-loading");
  try {
    const result = await refreshFirebase();
    if (result) {
      renderCurrent(result.current);
      updateHistory(result.history);
      updateConnection({ state: "connected", configured: true });
    } else if (!isFirebaseConfigured()) {
      updateConnection({ state: "waiting", configured: false });
    }
  } catch (error) {
    updateConnection({ state: "error", configured: true, message: error.message });
  } finally {
    elements.refreshButton.classList.remove("is-loading");
  }
}

function exportCsv() {
  if (!filteredMeasurements.length) return;
  const rows = [
    ["Waktu pengukuran", "Debit Master (L/menit)", "Total Debit Cabang (L/menit)", "Selisih Debit (L/menit)", "Threshold (L/menit)", "Status deteksi"],
    ...filteredMeasurements.map((item) => [formatTimestamp(item.timestamp), item.master, item.totalBranches, item.delta, item.threshold, item.status]),
  ];
  const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "riwayat-pengukuran.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

elements.historyFilter.addEventListener("submit", (event) => {
  event.preventDefault();
  applyFilters();
});
elements.resetFilter.addEventListener("click", () => {
  elements.filterFrom.value = "";
  elements.filterTo.value = "";
  applyFilters();
});
elements.exportButton.addEventListener("click", exportCsv);
elements.refreshButton.addEventListener("click", refreshData);
elements.chartRange.addEventListener("change", renderChart);

document.querySelectorAll(".nav-link").forEach((link) => {
  link.addEventListener("click", () => {
    document.querySelectorAll(".nav-link").forEach((item) => item.classList.remove("is-active"));
    link.classList.add("is-active");
  });
});

renderCurrent(null);
renderHistory();
renderChart();
refreshIcons();
connectFirebase({
  onCurrent: renderCurrent,
  onHistory: updateHistory,
  onConnection: updateConnection,
});