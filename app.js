// app.js
// ----------------------------------------------------------
// 1. Firebase
// ----------------------------------------------------------
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  updateDoc,
  doc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAvUK_u1l_tat4Lhq33XEjazyoM5Q8b4RY",
  authDomain: "parques-lima-a3c9e.firebaseapp.com",
  projectId: "parques-lima-a3c9e",
  storageBucket: "parques-lima-a3c9e.firebasestorage.app",
  messagingSenderId: "720682691966",
  appId: "1:720682691966:web:ec4e356aa3248b5190572f",
  measurementId: "G-J6M6C7FNQX",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const placesCol = collection(db, "places");

// ----------------------------------------------------------
// 2. Estado global
// ----------------------------------------------------------
let places = [];
let currentDetailPlace = null;
let notesSaveTimeout = null;

const state = {
  search: "",
  sort: "az",
  filters: {
    type: "all", // all | parque | fundo
    ideal: "all", // all | familia | pareja | amigos | mascotas | juegos
    budget: "any", // any | low | medium | high
    onlyPending: false,
  },
  compact: false,
};

// ----------------------------------------------------------
// 3. Helpers DOM
// ----------------------------------------------------------
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// Elementos principales
const resultsContainer = $("#resultsContainer");
const searchInput = $("#searchInput");
const sortSelect = $("#sortSelect");
const progressLabel = $("#progressLabel");

// filtros
const typeChips = $$("[data-filter-type]");
const idealChips = $$("[data-filter-ideal]");
const budgetChips = $$("[data-filter-budget]");

// toggles
const pendingToggle = $("#onlyPendingToggle");
const compactToggle = $("#compactToggle");
const darkToggle = $("#darkModeToggle");

// modal Nuevo lugar
const addBtn = $("#addBtn");
const addModal = $("#addModal");
const addForm = $("#addForm");
const addCancel = $("#addCancel");
const addCloseXs = $("#addCloseXs");
const addName = $("#addName");
const addDistrict = $("#addDistrict");
const addType = $("#addType");
const addNotes = $("#addNotes");
const addVideo = $("#addVideo");
const addMapUrl = $("#addMapUrl");
const serviceInputs = $$("input[name='service']");
const idealInputs = $$("input[name='ideal']");

// modal Detalle
const detailModal = $("#detailModal");
const detailClose = $("#detailClose");
const detailName = $("#detailName");
const detailDistrict = $("#detailDistrict");
const detailType = $("#detailType");
const detailTime = $("#detailTime");
const detailDistance = $("#detailDistance");
const detailStatus = $("#detailStatus");
const detailLastVisit = $("#detailLastVisit");
const detailServices = $("#detailServices");
const detailNotesText = $("#detailNotesText");
const detailNotesInput = $("#detailNotesInput");
const detailVideo = $("#detailVideo");
const detailMapsBtn = $("#detailMapsBtn");
const detailWazeBtn = $("#detailWazeBtn");
const detailVisitedBtn = $("#detailVisitedBtn");
const detailFavoriteBtn = $("#detailFavoriteBtn");

// ----------------------------------------------------------
// 4. Utilidades
// ----------------------------------------------------------
function showModal(el) {
  if (!el) return;
  el.hidden = false;
  el.style.display = "flex";
  document.body.classList.add("modal-open");
}

function hideModal(el) {
  if (!el) return;
  el.hidden = true;
  el.style.display = "none";
  if (!addModal || addModal.hidden) {
    if (!detailModal || detailModal.hidden) {
      document.body.classList.remove("modal-open");
    }
  }
}

function formatTimestamp(ts) {
  if (!ts) return "";
  try {
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString("es-PE", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

function buildMapsUrl(place) {
  if (place.mapUrl) return place.mapUrl;
  const query = encodeURIComponent(
    `${place.name || ""} ${place.district || "Lima, Perú"}`
  );
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

function buildWazeUrl(place) {
  const query = encodeURIComponent(
    `${place.name || ""} ${place.district || "Lima, Perú"}`
  );
  return `https://waze.com/ul?q=${query}&navigate=yes`;
}

function openMaps(place) {
  window.open(buildMapsUrl(place), "_blank", "noopener");
}

function openWaze(place) {
  window.open(buildWazeUrl(place), "_blank", "noopener");
}

function renderServicesIcons(services = []) {
  if (!services || !services.length) {
    return `<span class="badge badge-soft">Sin servicios registrados</span>`;
  }

  const labels = {
    juegos: "🎠 Juegos",
    estacionamiento: "🅿 Estacionamiento",
    baños: "🚻 Baños",
    parrillas: "🍖 Parrillas",
    mascotas: "🐾 Pet friendly",
    comida: "🍔 Comida cerca",
    laguna: "🌊 Laguna",
    vista: "🌅 Buena vista",
  };

  return services
    .map((s) => {
      const key = String(s).toLowerCase();
      const label = labels[key] || s;
      return `<span class="chip chip-service">${label}</span>`;
    })
    .join("");
}

// ----------------------------------------------------------
// 5. Firestore: tiempo real
// ----------------------------------------------------------
function initRealtimeListener() {
  const qRef = query(placesCol, orderBy("createdAt", "asc"));

  onSnapshot(qRef, (snapshot) => {
    places = snapshot.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));
    render();
  });
}

// ----------------------------------------------------------
// 6. Filtros + ordenamiento
// ----------------------------------------------------------
function applyFiltersAndSort() {
  const { search, sort, filters } = state;
  let list = [...places];

  // búsqueda
  if (search.trim()) {
    const term = search.trim().toLowerCase();
    list = list.filter((p) => {
      return (
        (p.name || "").toLowerCase().includes(term) ||
        (p.district || "").toLowerCase().includes(term) ||
        (p.type || "").toLowerCase().includes(term)
      );
    });
  }

  // tipo
  if (filters.type !== "all") {
    list = list.filter((p) => (p.type || "parque") === filters.type);
  }

  // ideal para
  if (filters.ideal !== "all") {
    list = list.filter((p) => {
      if (!Array.isArray(p.idealFor)) return false;
      return p.idealFor.includes(filters.ideal);
    });
  }

  // presupuesto (si lo usas)
  if (filters.budget !== "any") {
    list = list.filter((p) => (p.budget || "any") === filters.budget);
  }

  // solo pendientes
  if (filters.onlyPending) {
    list = list.filter((p) => !p.visited);
  }

  // orden
  list.sort((a, b) => {
    const nameA = (a.name || "").toLowerCase();
    const nameB = (b.name || "").toLowerCase();

    switch (sort) {
      case "za":
        return nameB.localeCompare(nameA);
      case "newest":
        return (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);
      case "oldest":
        return (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0);
      case "az":
      default:
        return nameA.localeCompare(nameB);
    }
  });

  return list;
}

// ----------------------------------------------------------
// 7. Render tarjetas + progreso
// ----------------------------------------------------------
function render() {
  if (!resultsContainer) return;

  const list = applyFiltersAndSort();

  if (!list.length) {
    resultsContainer.innerHTML = `
      <div class="empty-state">
        <p>No se encontraron lugares con los filtros seleccionados.</p>
        <p class="empty-state-small">
          Prueba quitar filtros o agrega un nuevo lugar con el botón +.
        </p>
      </div>
    `;
  } else {
    resultsContainer.innerHTML = list.map(renderPlaceCard).join("");
  }

  updateProgress();
}

function renderPlaceCard(place) {
  const visited = !!place.visited;
  const favorite = !!place.favorite;

  const statusLabel = visited ? "Visitado" : "Pendiente";
  const statusClass = visited ? "chip-visited" : "chip-pending";

  const favoriteBadge = favorite
    ? `<span class="badge badge-favorite">★ Favorito</span>`
    : "";

  const typeLabel =
    (place.type === "fundo" && "Campestre / Fundo") ||
    (place.type === "parque" && "Parque") ||
    place.type ||
    "Lugar";

  const timeLabel = place.time || "No disponible";
  const distanceLabel = place.distance || "No disponible";

  return `
    <article class="place-card" data-id="${place.id}">
      <div class="place-card-header">
        <h3 class="place-title">${place.name || "Sin nombre"}</h3>
        ${favoriteBadge}
      </div>
      <p class="place-line"><span>Distrito:</span> ${
        place.district || "Sin distrito"
      }</p>
      <p class="place-line"><span>Tipo:</span> ${typeLabel}</p>
      <p class="place-line"><span>Tiempo:</span> ${timeLabel}</p>
      <p class="place-line"><span>Distancia:</span> ${distanceLabel}</p>
      <div class="place-status-row">
        <span class="chip chip-status ${statusClass}">${statusLabel}</span>
      </div>
      <div class="place-actions">
        <button class="btn-pill btn-maps" data-action="maps" data-id="${
          place.id
        }">
          📍 Maps
        </button>
        <button class="btn-pill btn-waze" data-action="waze" data-id="${
          place.id
        }">
          🚗 Waze
        </button>
        <button class="btn-pill btn-secondary" data-action="detail" data-id="${
          place.id
        }">
          Ver detalle
        </button>
      </div>
    </article>
  `;
}

function updateProgress() {
  if (!progressLabel) return;
  const total = places.length;
  const visitedCount = places.filter((p) => p.visited).length;
  const percent = total ? Math.round((visitedCount / total) * 100) : 0;
  progressLabel.textContent = `${visitedCount}/${total} (${percent}%)`;
}

// clic en tarjetas / botones (delegación, un solo listener)
let cardsHandlerAttached = false;
function attachCardEvents() {
  if (cardsHandlerAttached || !resultsContainer) return;

  resultsContainer.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (btn) {
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      const place = places.find((p) => p.id === id);
      if (!place) return;

      if (action === "maps") openMaps(place);
      else if (action === "waze") openWaze(place);
      else if (action === "detail") openDetailModal(place);
      return;
    }

    const card = e.target.closest(".place-card");
    if (card) {
      const id = card.dataset.id;
      const place = places.find((p) => p.id === id);
      if (place) openDetailModal(place);
    }
  });

  cardsHandlerAttached = true;
}

// ----------------------------------------------------------
// 8. Modal "Nuevo lugar"
// ----------------------------------------------------------
function readCheckedValues(nodeList) {
  return Array.from(nodeList)
    .filter((i) => i.checked)
    .map((i) => i.value);
}

function openAddModal() {
  hideModal(detailModal);
  showModal(addModal);
}

function closeAddModal() {
  hideModal(addModal);
  addForm?.reset();
  serviceInputs.forEach((i) => (i.checked = false));
  idealInputs.forEach((i) => (i.checked = false));
}

addBtn?.addEventListener("click", openAddModal);
addCancel?.addEventListener("click", closeAddModal);
addCloseXs?.addEventListener("click", closeAddModal);

addModal?.addEventListener("click", (e) => {
  if (e.target === addModal) closeAddModal();
});

addForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = addName?.value.trim();
  const district = addDistrict?.value.trim();

  if (!name || !district) {
    alert("Por favor completa al menos Nombre y Distrito.");
    return;
  }

  const newPlace = {
    name,
    district,
    type: addType?.value || "parque",
    services: readCheckedValues(serviceInputs),
    idealFor: readCheckedValues(idealInputs),
    notes: addNotes?.value.trim() || "",
    video: addVideo?.value.trim() || "",
    mapUrl: addMapUrl?.value.trim() || "",
    visited: false,
    favorite: false,
    createdAt: serverTimestamp(),
  };

  try {
    await addDoc(placesCol, newPlace);
    closeAddModal();
  } catch (err) {
    console.error("Error al guardar lugar:", err);
    alert("Ocurrió un error al guardar. Intenta nuevamente.");
  }
});

// ----------------------------------------------------------
// 9. Modal de detalle (notas en tiempo real, visitado, favorito)
// ----------------------------------------------------------
async function saveNotes(placeId, notes) {
  if (!placeId) return;
  try {
    await updateDoc(doc(db, "places", placeId), { notes });
  } catch (err) {
    console.error("Error al guardar notas:", err);
  }
}

async function toggleVisited(place) {
  if (!place?.id) return;
  const newVisited = !place.visited;
  const patch = { visited: newVisited };
  if (newVisited) patch.lastVisit = serverTimestamp();

  try {
    await updateDoc(doc(db, "places", place.id), patch);
  } catch (err) {
    console.error("Error al cambiar estado visitado:", err);
  }
}

async function toggleFavorite(place) {
  if (!place?.id) return;
  const newFavorite = !place.favorite;
  try {
    await updateDoc(doc(db, "places", place.id), { favorite: newFavorite });
  } catch (err) {
    console.error("Error al cambiar favorito:", err);
  }
}

function openDetailModal(place) {
  hideModal(addModal);
  currentDetailPlace = place;

  if (detailName) detailName.textContent = place.name || "Sin nombre";
  if (detailDistrict)
    detailDistrict.textContent = place.district || "Distrito sin info";

  if (detailType) {
    detailType.textContent =
      place.type === "fundo"
        ? "Campestre / Fundo"
        : place.type === "parque"
        ? "Parque"
        : place.type || "Lugar";
  }

  if (detailTime) detailTime.textContent = place.time || "No disponible";
  if (detailDistance)
    detailDistance.textContent = place.distance || "No disponible";

  if (detailStatus)
    detailStatus.textContent = place.visited
      ? "Estado: Visitado"
      : "Estado: Pendiente por visitar";

  if (detailLastVisit)
    detailLastVisit.textContent = place.visited
      ? `Última visita: ${formatTimestamp(place.lastVisit) || "No disponible"}`
      : "Aún no registras una visita.";

  if (detailServices)
    detailServices.innerHTML = renderServicesIcons(place.services);

  const notesValue = place.notes || "";
  if (detailNotesText)
    detailNotesText.textContent =
      notesValue.trim() || "Sin notas adicionales.";
  if (detailNotesInput) {
    detailNotesInput.value = notesValue;
    detailNotesInput.oninput = () => {
      const value = detailNotesInput.value.trim();
      if (detailNotesText)
        detailNotesText.textContent =
          value || "Sin notas adicionales.";
      clearTimeout(notesSaveTimeout);
      notesSaveTimeout = setTimeout(() => {
        if (currentDetailPlace) {
          saveNotes(currentDetailPlace.id, value);
        }
      }, 600);
    };
  }

  if (detailVideo) {
    if (place.video) {
      detailVideo.innerHTML = `<a href="${place.video}" target="_blank" rel="noopener">Abrir enlace</a>`;
    } else {
      detailVideo.textContent = "Sin video o enlace adicional.";
    }
  }

  if (detailMapsBtn) detailMapsBtn.onclick = () => openMaps(place);
  if (detailWazeBtn) detailWazeBtn.onclick = () => openWaze(place);

  if (detailVisitedBtn) {
    detailVisitedBtn.textContent = place.visited
      ? "Marcar como pendiente"
      : "Marcar como visitado";
    detailVisitedBtn.onclick = async () => {
      await toggleVisited(place);
    };
  }

  if (detailFavoriteBtn) {
    detailFavoriteBtn.textContent = place.favorite
      ? "Quitar de favoritos"
      : "Agregar a favoritos";
    detailFavoriteBtn.onclick = async () => {
      await toggleFavorite(place);
    };
  }

  showModal(detailModal);
}

function closeDetailModal() {
  hideModal(detailModal);
  currentDetailPlace = null;
}

detailClose?.addEventListener("click", closeDetailModal);
detailModal?.addEventListener("click", (e) => {
  if (e.target === detailModal) closeDetailModal();
});

// Escape → cerrar modales
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeDetailModal();
    closeAddModal();
  }
});

// ----------------------------------------------------------
// 10. Filtros UI + modo oscuro
// ----------------------------------------------------------
searchInput?.addEventListener("input", () => {
  state.search = searchInput.value;
  render();
});

sortSelect?.addEventListener("change", () => {
  state.sort = sortSelect.value || "az";
  render();
});

typeChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const value = chip.dataset.filterType || "all";
    state.filters.type = value;
    typeChips.forEach((c) => c.classList.toggle("is-active", c === chip));
    render();
  });
});

idealChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const value = chip.dataset.filterIdeal || "all";
    state.filters.ideal = value;
    idealChips.forEach((c) => c.classList.toggle("is-active", c === chip));
    render();
  });
});

budgetChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const value = chip.dataset.filterBudget || "any";
    state.filters.budget = value;
    budgetChips.forEach((c) => c.classList.toggle("is-active", c === chip));
    render();
  });
});

pendingToggle?.addEventListener("change", () => {
  state.filters.onlyPending = !!pendingToggle.checked;
  render();
});

compactToggle?.addEventListener("change", () => {
  state.compact = !!compactToggle.checked;
  document.body.classList.toggle("compact-mode", state.compact);
});

// modo oscuro con localStorage
function applyStoredTheme() {
  const saved = localStorage.getItem("parks_theme");
  if (saved === "dark") {
    document.body.classList.add("dark-mode");
    if (darkToggle) darkToggle.checked = true;
  } else {
    document.body.classList.remove("dark-mode");
    if (darkToggle) darkToggle.checked = false;
  }
}

darkToggle?.addEventListener("change", () => {
  if (darkToggle.checked) {
    localStorage.setItem("parks_theme", "dark");
  } else {
    localStorage.setItem("parks_theme", "light");
  }
  applyStoredTheme();
});

// ----------------------------------------------------------
// 11. Init
// ----------------------------------------------------------
applyStoredTheme();
attachCardEvents();
initRealtimeListener();
render();
