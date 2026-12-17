// Local route finder: Photon for place search, GraphHopper for the route polyline,
// Leaflet + OpenStreetMap tiles for the map. All API calls go to this page's own
// server (server.py), which forwards them to the local backends.

const START = { center: [54.4, -3.2], zoom: 6 }; // United Kingdom

const map = L.map("map").setView(START.center, START.zoom);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);

const COLORS = { from: "#1a7f37", to: "#cf222e" };
const points = { from: null, to: null }; // { lat, lon, label, marker }
let routeSeq = 0;

const resultEl = document.getElementById("result");

// ---------- helpers ----------

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function getJson(url) {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
}

// Photon feature -> short title + secondary line
function describe(f) {
  const p = f.properties;
  const street = [p.street, p.housenumber].filter(Boolean).join(" ");
  const title = p.name || street || p.city || p.osm_value;
  const place = [p.name ? street : "", p.district, p.city || p.locality, p.country].filter(Boolean);
  const kind = p.osm_value && p.osm_value !== "yes" ? p.osm_value.replace(/_/g, " ") : "";
  return { title, meta: [kind, ...place].filter(Boolean).join(" · ") };
}

// Google-compatible encoded polyline decoder (same algorithm Google Maps uses).
function decodePolyline(str, factor = 1e5) {
  const out = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => {
    let b, shift = 0, result = 0;
    do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    return (result & 1) ? ~(result >> 1) : (result >> 1);
  };
  while (i < str.length) {
    lat += next();
    lng += next();
    out.push([lat / factor, lng / factor]);
  }
  return out;
}

function formatDistance(m) { return m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m) + " m"; }
function formatTime(ms) {
  const min = Math.round(ms / 60000);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

// ---------- points & markers ----------

function markerIcon(color) {
  return L.divIcon({
    className: "",
    html: `<div style="width:18px;height:18px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function setPoint(key, lat, lon, label) {
  const input = document.getElementById(key);
  input.value = label;
  const existing = points[key];
  if (existing) {
    existing.lat = lat; existing.lon = lon; existing.label = label;
    existing.marker.setLatLng([lat, lon]);
  } else {
    const marker = L.marker([lat, lon], { draggable: true, icon: markerIcon(COLORS[key]) }).addTo(map);
    marker.on("dragend", async () => {
      const { lat, lng } = marker.getLatLng();
      setPoint(key, lat, lng, await reverseLabel(lat, lng));
    });
    points[key] = { lat, lon, label, marker };
  }
  updateRoute();
}

function clearPoint(key) {
  if (points[key]) { map.removeLayer(points[key].marker); points[key] = null; }
  document.getElementById(key).value = "";
}

async function reverseLabel(lat, lon) {
  const fallback = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  try {
    const data = await getJson(`/api/reverse?lat=${lat}&lon=${lon}`);
    const f = data.features && data.features[0];
    if (!f) return fallback;
    const { title, meta } = describe(f);
    return meta ? `${title}, ${meta.split(" · ").slice(1, 3).join(", ")}`.replace(/, $/, "") : title;
  } catch {
    return fallback;
  }
}

// Click the map: fill From first, then To, then move To.
map.on("click", async e => {
  const key = !points.from ? "from" : "to";
  const { lat, lng } = e.latlng;
  setPoint(key, lat, lng, "…");
  setPoint(key, lat, lng, await reverseLabel(lat, lng));
});

// ---------- search boxes ----------

document.querySelectorAll(".field").forEach(field => {
  const key = field.dataset.key;
  const input = field.querySelector("input");
  const list = field.querySelector(".suggest");
  let features = [];
  let active = -1;
  let seq = 0;
  let noMatches = false; // true only right after a search that found nothing

  const render = () => {
    list.innerHTML = features.length
      ? features.map((f, i) => {
          const { title, meta } = describe(f);
          return `<li data-i="${i}" class="${i === active ? "active" : ""}"><div class="name">${escapeHtml(title)}</div><div class="meta">${escapeHtml(meta)}</div></li>`;
        }).join("")
      : (noMatches ? `<li class="none">No matches</li>` : "");
  };

  const choose = i => {
    const f = features[i];
    if (!f) return;
    const [lon, lat] = f.geometry.coordinates;
    features = []; active = -1; noMatches = false; render();
    setPoint(key, lat, lon, describe(f).title);
    if (!points.from || !points.to) map.setView([lat, lon], Math.max(map.getZoom(), 14));
  };

  const search = debounce(async q => {
    const my = ++seq;
    if (q.length < 2) { features = []; noMatches = false; render(); return; }
    const c = map.getCenter();
    try {
      const data = await getJson(`/api/search?q=${encodeURIComponent(q)}&lat=${c.lat}&lon=${c.lng}&zoom=${map.getZoom()}&limit=7`);
      if (my !== seq) return; // a newer keystroke won
      features = data.features || [];
      active = features.length ? 0 : -1;
      noMatches = features.length === 0;
      render();
    } catch (err) {
      if (my === seq) { features = []; list.innerHTML = `<li class="none">${escapeHtml(err.message)}</li>`; }
    }
  }, 200);

  input.addEventListener("input", () => search(input.value.trim()));
  input.addEventListener("focus", () => { if (input.value.trim() && !points[key]) search(input.value.trim()); });
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" && features.length) { active = (active + 1) % features.length; render(); e.preventDefault(); }
    else if (e.key === "ArrowUp" && features.length) { active = (active - 1 + features.length) % features.length; render(); e.preventDefault(); }
    else if (e.key === "Enter") { choose(active); e.preventDefault(); }
    else if (e.key === "Escape") { features = []; noMatches = false; render(); }
  });
  input.addEventListener("blur", () => setTimeout(() => { features = []; noMatches = false; render(); }, 150));
  list.addEventListener("mousedown", e => {
    const li = e.target.closest("li[data-i]");
    if (li) { e.preventDefault(); choose(Number(li.dataset.i)); }
  });
});

// ---------- routing ----------

// Two ways to drive. "fun" is set up in graphhopper/custom_models/fun.json and
// uses hybrid mode (LM), so it needs ch.disable=true.
const MODES = {
  fast: { label: "Fast", color: "#0969da", query: "profile=car" },
  fun: { label: "Fun", color: "#bf3989", query: "profile=fun&ch.disable=true" },
};
let routes = {}; // mode -> { path, latlngs, line }
let selected = "fast";

function clearRoutes() {
  Object.values(routes).forEach(r => r.line && map.removeLayer(r.line));
  routes = {};
}

async function fetchRoute(mode, from, to) {
  const url = `/api/route?point=${from.lat},${from.lon}&point=${to.lat},${to.lon}&${MODES[mode].query}&instructions=false&elevation=false`;
  const data = await getJson(url);
  const path = data.paths[0];
  return { path, latlngs: decodePolyline(path.points, path.points_encoded_multiplier || 1e5) };
}

function drawRoutes() {
  Object.entries(routes).forEach(([mode, r]) => {
    if (r.line) map.removeLayer(r.line);
    if (!r.latlngs) return;
    const on = mode === selected;
    r.line = L.polyline(r.latlngs, { color: MODES[mode].color, weight: on ? 6 : 4, opacity: on ? 0.9 : 0.45 }).addTo(map);
    r.line.on("click", e => { L.DomEvent.stopPropagation(e); selectRoute(mode); });
  });
  routes[selected]?.line?.bringToFront();
}

// Fast/Fun toggle under the search boxes. It works before a route exists too:
// the choice is remembered and that route is highlighted when it arrives.
const toggleButtons = document.querySelectorAll(".toggle button");
function syncToggle() {
  toggleButtons.forEach(b => b.setAttribute("aria-checked", String(b.dataset.mode === selected)));
}
toggleButtons.forEach(b => (b.onclick = () => selectRoute(b.dataset.mode)));

function selectRoute(mode) {
  selected = mode;
  syncToggle();
  if (!Object.keys(routes).length) return; // no route yet
  drawRoutes();
  renderResult();
  if (routes[mode]?.latlngs) map.fitBounds(L.latLngBounds(routes[mode].latlngs), { padding: [40, 40] });
}

function delta(mode) {
  const a = routes[mode]?.path, b = routes.fast?.path;
  if (mode === "fast" || !a || !b) return "";
  if (a.points === b.points) return "Same as fast";
  const min = Math.round((a.time - b.time) / 60000);
  return min > 0 ? `+${formatTime(a.time - b.time)}` : min < 0 ? `−${formatTime(b.time - a.time)}` : "Same time";
}

function renderResult() {
  const cards = Object.keys(MODES).map(mode => {
    const r = routes[mode];
    const body = r?.error
      ? `<div class="k">${escapeHtml(r.error)}</div>`
      : r?.path
        ? `<div class="v">${formatTime(r.path.time)}</div><div class="k">${formatDistance(r.path.distance)}${delta(mode) ? " · " + delta(mode) : ""}</div>`
        : `<div class="k">Routing…</div>`;
    return `<button type="button" class="mode ${mode === selected ? "on" : ""}" data-mode="${mode}" style="--c:${MODES[mode].color}">
      <div class="name">${MODES[mode].label}</div>${body}</button>`;
  }).join("");

  const r = routes[selected];
  const encoded = r?.path?.points;
  resultEl.innerHTML = `
    <div class="modes">${cards}</div>
    ${encoded ? `
      <label for="poly" style="font-size:12px;font-weight:600">${MODES[selected].label} route: encoded polyline (Google format)</label>
      <textarea id="poly" readonly>${escapeHtml(encoded)}</textarea>
      <div class="row"><button id="copy" type="button">Copy polyline</button></div>
      <p class="hint">Fun prefers twisty, rural B roads and minor roads through national parks and National Landscapes. Decode the polyline with <code>google.maps.geometry.encoding.decodePath()</code>.</p>` : ""}`;
  resultEl.querySelectorAll(".mode").forEach(b => (b.onclick = () => selectRoute(b.dataset.mode)));
  const copy = document.getElementById("copy");
  if (copy) copy.onclick = async e => {
    await navigator.clipboard.writeText(encoded);
    e.target.textContent = "Copied ✓";
    setTimeout(() => (e.target.textContent = "Copy polyline"), 1500);
  };
}

async function updateRoute() {
  const { from, to } = points;
  if (!from || !to) return;
  const my = ++routeSeq;
  clearRoutes();
  routes = { fast: {}, fun: {} };
  renderResult();
  let fitted = false;
  await Promise.all(Object.keys(MODES).map(async mode => {
    let r;
    try { r = await fetchRoute(mode, from, to); } catch (err) { r = { error: err.message }; }
    if (my !== routeSeq) return;
    routes[mode] = r;
    drawRoutes();
    if (r.path && !fitted) { map.fitBounds(L.latLngBounds(r.latlngs), { padding: [40, 40] }); fitted = true; }
    renderResult();
  }));
  if (my === routeSeq) {
    const all = Object.values(routes).filter(r => r.latlngs).flatMap(r => r.latlngs);
    if (all.length) map.fitBounds(L.latLngBounds(all), { padding: [40, 40] });
  }
}

// ---------- buttons ----------

document.getElementById("swap").onclick = () => {
  const a = points.from, b = points.to;
  clearPoint("from"); clearPoint("to");
  if (b) setPoint("from", b.lat, b.lon, b.label);
  if (a) setPoint("to", a.lat, a.lon, a.label);
};

document.getElementById("clear").onclick = () => {
  clearPoint("from"); clearPoint("to");
  clearRoutes();
  routeSeq++;
  resultEl.innerHTML = `<p class="hint">Pick two places to get a route. You can drag the markers afterwards.</p>`;
  map.setView(START.center, START.zoom);
};
