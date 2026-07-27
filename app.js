// ================================
// KONFIGURASI
// ================================
const CONFIG = {
  engineLimit: 2000,
  gearLimit: 4000,
  warningThreshold: 200,
  minDistance: 10, // meter
  minSpeed: 5, // km/jam
};

// ================================
// STATE
// ================================
let state = {
  totalKM: 0,
  engineKM: 0,
  gearKM: 0,
  history: [],
  isTracking: false,
  watchId: null,
  lastPosition: null,
  path: [],
  map: null,
  marker: null,
  polyline: null,

  // Flag penahan notifikasi agar tidak berulang kali terkirim saat jalan
  notified: {
    engineWarn: false,
    engineLimit: false,
    gearWarn: false,
    gearLimit: false,
  },
};

// ================================
// INIT APPLICATION
// ================================
document.addEventListener("DOMContentLoaded", () => {
  loadState();
  updateUI();
  initMap(); // Memanggil inisialisasi peta Leaflet
  checkOilStatus();
  requestNotificationPermission();

  document.getElementById("btn-track").addEventListener("click", startTracking);

  document.getElementById("btn-stop").addEventListener("click", stopTracking);
});

// Expose fungsi resetOil ke window agar bisa dipanggil dari onclick di HTML
window.resetOil = resetOil;

// ================================
// LEAFLET MAP INIT
// ================================
function initMap() {
  // 1. Inisialisasi peta awal
  const defaultCoords = [-6.2, 106.8];
  state.map = L.map("map").setView(defaultCoords, 15);

  // 2. Load tile dari OpenStreetMap
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(state.map);

  // 3. Tambahkan Marker awal
  state.marker = L.marker(defaultCoords).addTo(state.map);

  // 4. Inisialisasi garis rute
  state.polyline = L.polyline([], {
    color: "#3b82f6",
    weight: 4,
    opacity: 0.8,
  }).addTo(state.map);

  // 5. AUTO-DETECT LOKASI PENGGUNA SAAT INI
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;

        // Pindahkan marker dan peta ke lokasi asli kamu
        updateMapMarker(latitude, longitude);

        // Simpan sebagai posisi terakhir
        state.lastPosition = { lat: latitude, lng: longitude };
      },
      (error) => {
        console.warn("Gagal mengambil lokasi awal:", error.message);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }
}

// ================================
// MAP UPDATE (LEAFLET VERSION) -> TETAP SAMA
// ================================
function updateMapMarker(lat, lng) {
  if (!state.marker || !state.map) return;
  const pos = [lat, lng];
  state.marker.setLatLng(pos);
  state.map.panTo(pos);
}

function updatePolyline() {
  if (!state.polyline) return;
  const leafletPath = state.path.map((p) => [p.lat, p.lng]);
  state.polyline.setLatLngs(leafletPath);
}

// ================================
// TRACKING GPS
// ================================
function startTracking() {
  if (!navigator.geolocation) {
    alert("Geolocation tidak didukung browser ini");
    return;
  }

  if (state.isTracking) return;

  state.isTracking = true;

  document.getElementById("btn-track").style.display = "none";
  document.getElementById("btn-stop").style.display = "block";

  const indicator = document.getElementById("status-indicator");
  if (indicator) {
    indicator.innerText = "🟡 Tracking";
    indicator.className = "status-badge status-on";
  }

  state.watchId = navigator.geolocation.watchPosition(
    (position) => {
      const { latitude, longitude, speed } = position.coords;

      updateMapMarker(latitude, longitude);

      if (state.lastPosition) {
        const dist = calculateDistance(
          state.lastPosition.lat,
          state.lastPosition.lng,
          latitude,
          longitude,
        );

        // Filter gerakan noise (jarak minimal & kecepatan minimal)
        if (
          dist > CONFIG.minDistance &&
          (!speed || speed * 3.6 > CONFIG.minSpeed)
        ) {
          const km = dist / 1000;

          state.totalKM += km;
          state.engineKM += km;
          state.gearKM += km;

          state.path.push({ lat: latitude, lng: longitude });

          updatePolyline();
          saveState();
          updateUI();
          checkOilStatus();
        }
      }

      state.lastPosition = {
        lat: latitude,
        lng: longitude,
      };
    },
    (error) => {
      console.error("GPS Error:", error);
    },
    {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 5000,
    },
  );
}

function stopTracking() {
  if (state.watchId) {
    navigator.geolocation.clearWatch(state.watchId);
  }

  state.isTracking = false;

  document.getElementById("btn-track").style.display = "block";
  document.getElementById("btn-stop").style.display = "none";

  const indicator = document.getElementById("status-indicator");
  if (indicator) {
    indicator.innerText = "🔴 Nonaktif";
    indicator.className = "status-badge status-off";
  }
}

// ================================
// HAVERSINE DISTANCE (Hasil: Meter)
// ================================
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000; // Radius bumi dalam meter
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// ================================
// CEK STATUS OLI & NOTIFIKASI
// ================================
function checkOilStatus() {
  const engineRem = CONFIG.engineLimit - state.engineKM;
  const gearRem = CONFIG.gearLimit - state.gearKM;

  updateStatusBadge("engine", engineRem);
  updateStatusBadge("gear", gearRem);

  // Notifikasi Oli Mesin
  if (engineRem <= CONFIG.warningThreshold && engineRem > 0) {
    if (!state.notified.engineWarn) {
      sendNotification(
        "⚠️ Oli Mesin Hampir Habis",
        `Sisa ${Math.floor(engineRem)} KM lagi.`,
      );
      state.notified.engineWarn = true;
    }
  } else if (engineRem <= 0) {
    if (!state.notified.engineLimit) {
      sendNotification(
        "🔧 Ganti Oli Mesin",
        "Jarak tempuh oli mesin sudah melebihi batas!",
      );
      state.notified.engineLimit = true;
    }
  }

  // Notifikasi Oli Gardan
  if (gearRem <= CONFIG.warningThreshold && gearRem > 0) {
    if (!state.notified.gearWarn) {
      sendNotification(
        "⚠️ Oli Gardan Hampir Habis",
        `Sisa ${Math.floor(gearRem)} KM lagi.`,
      );
      state.notified.gearWarn = true;
    }
  } else if (gearRem <= 0) {
    if (!state.notified.gearLimit) {
      sendNotification(
        "🔧 Ganti Oli Gardan",
        "Jarak tempuh oli gardan sudah melebihi batas!",
      );
      state.notified.gearLimit = true;
    }
  }
}

// ================================
// UPDATE BADGE & PROGRESS BAR
// ================================
function updateStatusBadge(type, remaining) {
  const el = document.getElementById(`${type}-status`);
  const bar = document.getElementById(`${type}-bar`);
  if (!el || !bar) return;

  const limit = type === "engine" ? CONFIG.engineLimit : CONFIG.gearLimit;
  const usedKM = type === "engine" ? state.engineKM : state.gearKM;

  let percentUsed = (usedKM / limit) * 100;
  if (percentUsed > 100) percentUsed = 100;

  bar.style.width = `${percentUsed}%`;

  if (remaining <= 0) {
    el.innerText = "HARUS GANTI";
    el.className = "badge status-danger";
    bar.className = "progress-bar bar-danger";
  } else if (remaining <= CONFIG.warningThreshold) {
    el.innerText = "Hampir";
    el.className = "badge status-warn";
    bar.className = "progress-bar bar-warn";
  } else {
    el.innerText = "Aman";
    el.className = "badge status-safe";
    bar.className = "progress-bar bar-safe";
  }
}

// ================================
// RESET OLI
// ================================
function resetOil(type) {
  const oilName = type === "engine" ? "Oli Mesin" : "Oli Gardan";

  if (!confirm(`Konfirmasi reset ${oilName}?`)) return;

  const date = new Date().toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  state.history.unshift({
    date,
    type: oilName,
    km: state.totalKM.toFixed(1),
  });

  if (type === "engine") {
    state.engineKM = 0;
    state.notified.engineWarn = false;
    state.notified.engineLimit = false;
  } else if (type === "gear") {
    state.gearKM = 0;
    state.notified.gearWarn = false;
    state.notified.gearLimit = false;
  }

  saveState();
  updateUI();
  checkOilStatus();

  sendNotification("✅ Servis Berhasil", `${oilName} berhasil di-reset.`);
}

// ================================
// UPDATE UI
// ================================
function updateUI() {
  const totalEl = document.getElementById("total-km");
  const engineKmEl = document.getElementById("engine-km");
  const gearKmEl = document.getElementById("gear-km");

  if (totalEl) totalEl.innerText = `${state.totalKM.toFixed(1)} KM`;
  if (engineKmEl)
    engineKmEl.innerText = `${state.engineKM.toFixed(1)} / ${CONFIG.engineLimit} KM`;
  if (gearKmEl)
    gearKmEl.innerText = `${state.gearKM.toFixed(1)} / ${CONFIG.gearLimit} KM`;

  const list = document.getElementById("history-list");
  if (list) {
    if (state.history.length === 0) {
      list.innerHTML = `<li style="justify-content: center; opacity: 0.6;">Belum ada riwayat servis</li>`;
    } else {
      list.innerHTML = state.history
        .map(
          (item) => `
                <li>
                    <span><strong>${item.type}</strong></span>
                    <span>${item.date} (${item.km} KM)</span>
                </li>
            `,
        )
        .join("");
    }
  }
}

// ================================
// STORAGE
// ================================
function saveState() {
  const dataToSave = {
    totalKM: state.totalKM,
    engineKM: state.engineKM,
    gearKM: state.gearKM,
    history: state.history,
    notified: state.notified,
  };

  localStorage.setItem("oilTrackerState", JSON.stringify(dataToSave));
}

function loadState() {
  const data = localStorage.getItem("oilTrackerState");
  if (!data) return;

  try {
    const parsed = JSON.parse(data);
    state.totalKM = parsed.totalKM || 0;
    state.engineKM = parsed.engineKM || 0;
    state.gearKM = parsed.gearKM || 0;
    state.history = parsed.history || [];
    state.notified = parsed.notified || state.notified;
  } catch (e) {
    console.error("Gagal membaca data tersimpan:", e);
  }
}

// ================================
// NOTIFIKASI
// ================================
function requestNotificationPermission() {
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }
}

function sendNotification(title, body) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, {
      body,
      icon: "icons/icon-192.png",
    });
  }
}
