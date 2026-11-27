const API_BASE = "https://starbucks-prediction-backend.vercel.app";
const DASHBOARD_API_BASE = "";
const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

const STORES = [
  { id: 3, name: "Tienda San Isidro" },
  { id: 5, name: "Lower Manhattan" },
  { id: 8, name: "Hell's Kitchen" },
];

const LEVEL_LABEL = { verde: "Listo", amarillo: "Vigilar", rojo: "Revisar" };
const INSIGHT = { leche: "leche entera", cafe: "café en grano", bolleria: "bollería" };
// redeply
const PRODUCTS = [
  { id: 22, name: "Drip coffee" },
  { id: 38, name: "Barista Espresso" },
  { id: 59, name: "Hot chocolate" },
  { id: 57, name: "Brewed Chai tea" },
  { id: 51, name: "Brewed Black tea" },
  { id: 47, name: "Brewed Green tea" },
  { id: 75, name: "Pastry" },
  { id: 77, name: "Scone" },
];

const OPTIMIZE_URL = `${DASHBOARD_API_BASE}/api/optimize-inventory`;

const mainEl = document.querySelector("main");
const clientModeLink = document.querySelector("#client-mode");
const storeButton = document.querySelector("#store-button");
const storeName = document.querySelector("#store-name");
const storeMenu = document.querySelector("#store-menu");
const totalEl = document.querySelector("#total");
const totalNote = document.querySelector("#total-note");
const limeSpark = document.querySelector("#lime-spark");
const updatedEl = document.querySelector("#updated");
const peakCard = document.querySelector("#peak-card");
const peakSlot = document.querySelector("#peak-slot");
const peakCustomers = document.querySelector("#peak-customers");
const chartEl = document.querySelector("#chart");
const chartTip = document.querySelector("#chart-tip");
const baristasEl = document.querySelector("#baristas");
const productsEl = document.querySelector("#products");
const banner = document.querySelector("#banner");
const bannerCount = document.querySelector("#banner-count");
const bannerSlot = document.querySelector("#banner-slot");
const bannerText = document.querySelector("#banner-text");
const bannerChecks = document.querySelector("#banner-checks");
const decisionFlow = document.querySelector("#decision-flow");

const invForm = document.querySelector("#inv-form");
const invProduct = document.querySelector("#inv-product");
const invHorizon = document.querySelector("#inv-horizon");
const invStock = document.querySelector("#inv-stock");
const invRun = document.querySelector("#inv-run");
const invSummary = document.querySelector("#inv-summary");
const invResult = document.querySelector("#inv-result");
const invUnitCost = document.querySelector("#inv-unit-cost");
const invOrderCost = document.querySelector("#inv-order-cost");
const invHoldingCost = document.querySelector("#inv-holding-cost");
const invStockoutCost = document.querySelector("#inv-stockout-cost");

const INVENTORY_EMPTY =
  "Elige un producto y pulsa «Generar plan con IA». Verás la demanda predicha y el pedido recomendado para cada día.";

let plan = null;
let storeId = 3;
let selectedIndex = 0;
let levelFilter = null;
let requestSerial = 0;
let inventorySerial = 0;
let inventoryBusy = false;
let analysisTimer = null;

function formatUpdated(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const today = new Date();
  const dayStart = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const diff = Math.round((dayStart(today) - dayStart(date)) / 86400000);
  const day = diff === 0 ? "Hoy" : diff === 1 ? "Ayer" : date.toLocaleDateString("es-PE", { day: "numeric", month: "short" });
  const time = date.toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit", hour12: true });
  return `${day}, ${time}`;
}

function formatTomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return `${date.getDate()} de ${MONTHS[date.getMonth()]} de ${date.getFullYear()}`;
}

function formatPlanDate(iso) {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)} ${date.getFullYear()}`;
}

function clampInteger(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function normalizeDayPlan(body) {
  body.hours = body.hours.map((hour) => {
    const customers = Number(hour.customers) || 0;
    const historical = Number(hour.historical_average);
    const lower = Number(hour.lower);
    const upper = Number(hour.upper);
    return {
      ...hour,
      customers,
      historical_average: Number.isFinite(historical) ? historical : customers,
      lower: Number.isFinite(lower) ? lower : customers,
      upper: Number.isFinite(upper) ? upper : customers,
    };
  });
  return body;
}

function displayHours() {
  return plan ? plan.hours : [];
}


function storeLabel(id) {
  return STORES.find((store) => store.id === id)?.name || `Tienda ${id}`;
}

function renderMenu() {
  storeMenu.replaceChildren();
  for (const store of STORES) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.role = "option";
    button.textContent = store.name;
    button.setAttribute("aria-selected", String(store.id === storeId));
    button.addEventListener("click", () => {
      closeMenu();
      if (store.id !== storeId) loadStore(store.id);
    });
    item.append(button);
    storeMenu.append(item);
  }
}

function openMenu() {
  storeMenu.hidden = false;
  storeButton.setAttribute("aria-expanded", "true");
}

function closeMenu() {
  storeMenu.hidden = true;
  storeButton.setAttribute("aria-expanded", "false");
}

function toggleMenu() {
  if (storeMenu.hidden) openMenu();
  else closeMenu();
}

function setBusy(isBusy) {
  mainEl.classList.toggle("is-busy", isBusy);
  mainEl.setAttribute("aria-busy", String(isBusy));
}

function render() {
  const store = storeLabel(storeId);
  const hours = displayHours();
  const peak = hours.find((hour) => hour.peak) || hours[0];
  storeName.textContent = store;
  if (clientModeLink) clientModeLink.href = `/recommender.html?store_id=${storeId}`;
  document.title = `Starbucks Predict · ${store}`;
  renderMenu();

  totalEl.textContent = hours
    .reduce((sum, hour) => sum + hour.customers, 0)
    .toLocaleString("es-PE");
  totalNote.hidden = !plan.model.fallback;
  if (plan.model.fallback) {
    totalNote.textContent = "El modelo no pudo estimar el día, así que usamos el promedio de ese mismo día de la semana.";
  }
  renderSpark();
  updatedEl.textContent = formatUpdated(plan.generated_at);
  peakSlot.textContent = peak.period_label;
  peakCustomers.textContent = `${peak.customers.toLocaleString("es-PE")} clientes`;
  peakCard.setAttribute("aria-label", `Ver la hora con más clientes, ${peak.period_label}`);

  renderChart();
  renderBaristas();
  renderProducts();
  paintFilter();
  paintBanner();
  paintDecisionFlow();
  banner.classList.remove("error");
  greetAssistant();
}

function renderBaristas() {
  baristasEl.replaceChildren();
  displayHours().forEach((hour, index) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "barista-row";
    row.dataset.index = String(index);
    if (hour.peak) row.classList.add("is-peak");
    if (index === selectedIndex) row.classList.add("is-selected");
    row.setAttribute("aria-pressed", String(index === selectedIndex));
    const label = document.createElement("span");
    label.className = "slot-name";
    label.textContent = hour.label;
    const count = document.createElement("strong");
    count.textContent = String(hour.baristas);
    const staff = document.createElement("span");
    staff.className = "staff";
    staff.append(crew(hour.baristas), count);
    row.append(label, staff);
    row.addEventListener("click", () => selectHour(index));
    baristasEl.append(row);
  });
}

function renderProducts() {
  productsEl.replaceChildren();
  displayHours().forEach((hour, index) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "product-row";
    row.dataset.index = String(index);
    if (hour.peak) row.classList.add("is-peak");
    if (index === selectedIndex) row.classList.add("is-selected");
    row.setAttribute("aria-pressed", String(index === selectedIndex));
    const label = document.createElement("span");
    label.className = "slot-name";
    label.textContent = hour.axis;
    row.append(label);
    for (const key of ["leche", "cafe", "bolleria"]) {
      const level = hour.products[key];
      row.append(levelPill(level));
    }
    row.addEventListener("click", () => selectHour(index));
    productsEl.append(row);
  });
}

function paintBanner() {
  const hour = displayHours()[selectedIndex];
  banner.classList.remove("error");
  const count = document.createElement("strong");
  count.textContent = String(hour.baristas);
  const unit = document.createElement("span");
  unit.className = "banner-unit";
  unit.textContent = hour.baristas === 1 ? "barista" : "baristas";
  bannerCount.replaceChildren(crew(hour.baristas), count, unit);
  bannerSlot.textContent = hour.label;
  bannerText.textContent =
    `El modelo estima ${hour.customers.toLocaleString("es-PE")} clientes ` +
    `(intervalo: ${hour.lower}–${hour.upper}). Con esa estimación, el turno necesita ${hour.baristas} ` +
    `${hour.baristas === 1 ? "barista" : "baristas"}.`;
  paintBannerChecks(hour);
}

function paintBannerChecks(hour) {
  if (!bannerChecks) return;
  bannerChecks.replaceChildren();
  if (hour.peak) {
    const peak = document.createElement("li");
    peak.className = "is-peak";
    peak.textContent = "Más gente";
    bannerChecks.append(peak);
  }
  for (const key of ["leche", "cafe", "bolleria"]) {
    const level = hour.products[key];
    if (level === "verde") continue;
    const item = document.createElement("li");
    item.className = level;
    item.textContent = `${LEVEL_LABEL[level]} ${INSIGHT[key]}`;
    bannerChecks.append(item);
  }
}

function paintDecisionFlow() {
  if (!decisionFlow || !plan) return;
  const hour = displayHours()[selectedIndex];
  const alerts = Object.entries(hour.products)
    .filter(([, level]) => level !== "verde")
    .map(([key, level]) => `${LEVEL_LABEL[level]} ${INSIGHT[key]}`);

  const node = (label, value, className) => {
    const item = document.createElement("div");
    item.className = `decision-node ${className}`;
    const small = document.createElement("span");
    small.textContent = label;
    const strong = document.createElement("strong");
    strong.textContent = value;
    item.append(small, strong);
    return item;
  };
  const arrow = () => {
    const item = document.createElement("span");
    item.className = "decision-arrow";
    item.setAttribute("aria-hidden", "true");
    item.textContent = "→";
    return item;
  };

  decisionFlow.replaceChildren(
    node("Predicción seleccionada", `${hour.customers} clientes`, "prediction"),
    arrow(),
    node(
      "Equipo recomendado",
      `${hour.baristas} ${hour.baristas === 1 ? "barista" : "baristas"}`,
      "staffing",
    ),
    arrow(),
    node("Acción en insumos", alerts.length ? alerts.join(" · ") : "Todo listo", "supplies"),
  );
  decisionFlow.classList.remove("is-updating");
  void decisionFlow.offsetWidth;
  decisionFlow.classList.add("is-updating");
}

function levelPill(level) {
  const pill = document.createElement("span");
  pill.className = `pill ${level}`;
  pill.dataset.level = level;
  pill.textContent = LEVEL_LABEL[level];
  return pill;
}

function selectHour(index) {
  if (!plan || index < 0 || index >= plan.hours.length || index === selectedIndex) {
    if (plan && index === selectedIndex) {
      paintBanner();
      paintDecisionFlow();
    }
    return;
  }
  selectedIndex = index;
  for (const row of document.querySelectorAll(".barista-row, .product-row")) {
    const selected = Number(row.dataset.index) === selectedIndex;
    row.classList.toggle("is-selected", selected);
    row.setAttribute("aria-pressed", String(selected));
  }
  renderChart();
  renderSpark();
  paintBanner();
  paintDecisionFlow();
}

function selectPeak() {
  if (!plan) return;
  const index = displayHours().findIndex((hour) => hour.peak);
  selectHour(index < 0 ? 0 : index);
  document.querySelector(`.barista-row[data-index="${selectedIndex}"]`)?.focus();
}

function moveHour(step) {
  if (!plan) return;
  selectHour(Math.max(0, Math.min(plan.hours.length - 1, selectedIndex + step)));
}

function paintFilter() {
  for (const pill of document.querySelectorAll(".pill")) {
    pill.classList.toggle("is-dim", Boolean(levelFilter) && pill.dataset.level !== levelFilter);
  }
  for (const button of document.querySelectorAll(".legend-btn")) {
    const on = button.dataset.level === levelFilter;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", String(on));
  }
}

function niceMax(value) {
  const padded = Math.max(value * 1.18, 4);
  const power = 10 ** Math.floor(Math.log10(padded));
  for (const step of [1, 2, 2.5, 4, 5, 10]) {
    const candidate = step * power;
    if (candidate >= padded) return candidate;
  }
  return padded;
}

function renderChart() {
  const hours = displayHours();
  const width = 640;
  const height = 320;
  const pad = { top: 28, right: 16, bottom: 32, left: 36 };
  const max = niceMax(Math.max(
    ...hours.map((hour) => Math.max(hour.upper, hour.customers, hour.historical_average)),
    1,
  ));
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const xAt = (index) => pad.left + (hours.length === 1 ? innerW / 2 : (index / (hours.length - 1)) * innerW);
  const yAt = (value) => pad.top + innerH - (value / max) * innerH;
  const points = hours.map((hour, index) => ({ x: xAt(index), y: yAt(hour.customers), hour, index }));
  const historyPoints = hours.map((hour, index) => ({
    x: xAt(index),
    y: yAt(hour.historical_average),
  }));
  const upperPoints = hours.map((hour, index) => ({ x: xAt(index), y: yAt(hour.upper) }));
  const lowerPoints = hours.map((hour, index) => ({ x: xAt(index), y: yAt(hour.lower) }));

  const grid = [];
  for (let tick = 0; tick <= 4; tick += 1) {
    const value = Math.round((max / 4) * tick);
    const y = yAt(value);
    grid.push(`
      <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="rgba(28,36,24,0.08)" />
      <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="#7b8576" font-size="11">${value}</text>
    `);
  }

  const curve = curvePath(points);
  const historyCurve = curvePath(historyPoints);
  const area = `${curve} L ${points[points.length - 1].x} ${yAt(0)} L ${points[0].x} ${yAt(0)} Z`;
  const rangeArea = [
    `M ${upperPoints.map((point) => `${point.x} ${point.y}`).join(" L ")}`,
    `L ${lowerPoints.slice().reverse().map((point) => `${point.x} ${point.y}`).join(" L ")}`,
    "Z",
  ].join(" ");
  const selected = points[selectedIndex];
  const dots = points.map((point) => {
    const active = point.index === selectedIndex;
    const radius = active ? 5.5 : 3.5;
    return `
      <circle class="hit" data-index="${point.index}" cx="${point.x}" cy="${point.y}" r="16" fill="transparent" />
      <circle class="forecast-dot${active ? " is-selected" : ""}" cx="${point.x}" cy="${point.y}" r="${radius}" fill="${active ? "#2f6b22" : "#7dba45"}" stroke="#ffffff" stroke-width="${active ? 2 : 0}" pointer-events="none" />
    `;
  }).join("");
  const labels = points.map((point) => `
    <text x="${point.x}" y="${height - 8}" text-anchor="middle" fill="${point.index === selectedIndex ? "#1c2418" : "#7b8576"}" font-size="11">${point.hour.axis}</text>
  `).join("");

  chartEl.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" role="presentation">
      <defs>
        <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#7dba45" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#7dba45" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${grid.join("")}
      <path class="forecast-range" d="${rangeArea}" fill="#9d87e8" fill-opacity="0.16"></path>
      <path class="forecast-area" d="${area}" fill="url(#area)"></path>
      <path class="history-line" d="${historyCurve}" fill="none" stroke="#98a092" stroke-width="2" stroke-dasharray="6 6" stroke-linejoin="round" stroke-linecap="round"></path>
      <path class="forecast-line" d="${curve}" fill="none" stroke="#2f6b22" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></path>
      ${dots}
      <text x="${selected.x}" y="${Math.max(16, selected.y - 14)}" text-anchor="middle" fill="#245c18" font-size="13" font-weight="700">${selected.hour.customers}</text>
      ${labels}
    </svg>
  `;
  chartEl.setAttribute(
    "aria-label",
    `${selected.hour.label}: la IA predice ${selected.hour.customers} clientes, ` +
    `entre ${selected.hour.lower} y ${selected.hour.upper}. Usa las flechas para cambiar de franja.`,
  );
  chartEl.classList.remove("is-revealing");
  void chartEl.offsetWidth;
  chartEl.classList.add("is-revealing");
}

function curvePath(points) {
  if (points.length === 0) return "";
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index === 0 ? 0 : index - 1];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    path += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return path;
}

function showTip(index, event) {
  const hour = displayHours()[index];
  const wrap = chartEl.parentElement.getBoundingClientRect();
  chartTip.hidden = false;
  chartTip.textContent =
    `${hour.label} · Modelo: ${hour.customers} (intervalo ${hour.lower}–${hour.upper}) · ` +
    `${hour.baristas} ${hour.baristas === 1 ? "barista" : "baristas"}`;
  const left = Math.min(Math.max(event.clientX - wrap.left, 70), wrap.width - 70);
  chartTip.style.left = `${left}px`;
  chartTip.style.top = `${event.clientY - wrap.top}px`;
}

function hideTip() {
  chartTip.hidden = true;
}

function showError(message) {
  banner.classList.add("error");
  bannerCount.textContent = "!";
  bannerSlot.textContent = "No se pudo calcular la jornada";
  bannerText.textContent = message;
  if (bannerChecks) bannerChecks.replaceChildren();
  totalNote.hidden = false;
  totalNote.textContent = "La predicción no está disponible.";
  if (limeSpark) limeSpark.hidden = true;
}

function crew(count) {
  const wrap = document.createElement("span");
  wrap.className = "crew";
  wrap.setAttribute("aria-hidden", "true");
  const shown = Math.min(Math.max(count, 0), 5);
  for (let index = 0; index < shown; index += 1) {
    wrap.append(document.createElement("i"));
  }
  if (count > shown) {
    const extra = document.createElement("b");
    extra.textContent = `+${count - shown}`;
    wrap.append(extra);
  }
  return wrap;
}

function renderSpark() {
  if (!limeSpark || !plan) return;
  const hours = displayHours();
  const max = Math.max(...hours.map((hour) => hour.customers), 1);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${hours.length * 16} 48`);
  svg.setAttribute("aria-hidden", "true");
  hours.forEach((hour, index) => {
    const bar = Math.max(4, (hour.customers / max) * 40);
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", String(index * 16 + 3));
    rect.setAttribute("y", String(44 - bar));
    rect.setAttribute("width", "10");
    rect.setAttribute("height", String(bar));
    rect.setAttribute("rx", "2");
    const selected = index === selectedIndex;
    rect.setAttribute("fill", selected ? "#142006" : "rgba(20,32,6,0.28)");
    svg.append(rect);
  });
  limeSpark.hidden = false;
  limeSpark.replaceChildren(svg);
}

function renderProductOptions() {
  invProduct.replaceChildren();
  for (const product of PRODUCTS) {
    const option = document.createElement("option");
    option.value = String(product.id);
    option.textContent = product.name;
    invProduct.append(option);
  }
  invProduct.value = String(PRODUCTS[0].id);
}

function setInventoryBusy(isBusy) {
  inventoryBusy = isBusy;
  invRun.disabled = isBusy;
  invRun.textContent = isBusy ? "La IA está calculando…" : "Generar plan con IA";
  invForm.setAttribute("aria-busy", String(isBusy));
  invResult.classList.toggle("is-loading", isBusy);
}

function resetInventory(message = INVENTORY_EMPTY) {
  inventorySerial += 1;
  setInventoryBusy(false);
  invSummary.hidden = true;
  invSummary.replaceChildren();
  invResult.replaceChildren();
  const note = document.createElement("p");
  note.className = "inv-note";
  note.textContent = message;
  invResult.append(note);
}

function readInventoryForm() {
  const body = {
    store_id: storeId,
    product_id: Number(invProduct.value),
    horizon_days: clampInteger(invHorizon.value, 1, 30, 7),
    initial_inventory: clampInteger(invStock.value, 0, 999999, 10),
  };

  const numericFields = [
    ["unit_purchase_cost", invUnitCost],
    ["order_fixed_cost", invOrderCost],
    ["holding_cost_per_unit", invHoldingCost],
    ["stockout_penalty_per_unit", invStockoutCost],
  ];
  for (const [key, input] of numericFields) {
    const raw = input.value.trim();
    if (raw === "") continue;
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 0) body[key] = value;
  }
  return body;
}

function summaryTile(label, value) {
  const tile = document.createElement("div");
  tile.className = "inv-tile";
  const labelEl = document.createElement("p");
  labelEl.className = "label";
  labelEl.textContent = label;
  const valueEl = document.createElement("p");
  valueEl.className = "value";
  valueEl.textContent = value;
  tile.append(labelEl, valueEl);
  return tile;
}

function renderInventoryTable(body) {
  const wrapper = document.createElement("div");
  wrapper.className = "table-scroll inv-table-scroll";

  const table = document.createElement("table");
  table.className = "inv-table";

  const caption = document.createElement("caption");
  caption.className = "inv-caption";
  const scope = body.store_id == null ? "Todas las tiendas" : storeLabel(body.store_id);
  caption.textContent = `Plan de ${body.plan.length} días para ${body.product_name} en ${scope}.`;
  table.append(caption);

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const title of ["Fecha", "Demanda predicha", "Hay al empezar", "Pedido recomendado", "Queda al cerrar", "Sin atender", "Costo del día"]) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = title;
    headRow.append(th);
  }
  thead.append(headRow);

  const tbody = document.createElement("tbody");
  for (const step of body.plan) {
    const row = document.createElement("tr");
    if (step.order_quantity > 0) row.classList.add("has-order");
    if (step.unmet_demand > 0) row.classList.add("has-unmet");

    const dateCell = document.createElement("th");
    dateCell.scope = "row";
    dateCell.textContent = formatPlanDate(step.date);

    const values = [
      step.predicted_demand.toLocaleString("es-PE"),
      step.starting_inventory.toLocaleString("es-PE"),
      step.order_quantity > 0 ? `+${step.order_quantity}` : "—",
      step.ending_inventory.toLocaleString("es-PE"),
      step.unmet_demand > 0 ? String(step.unmet_demand) : "—",
      step.day_cost.toFixed(2),
    ];
    const cells = values.map((value, index) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      if (index === 2) cell.className = "inv-order";
      if (index === 4 && step.unmet_demand > 0) cell.className = "inv-unmet";
      return cell;
    });

    row.append(dateCell, ...cells);
    tbody.append(row);
  }

  table.append(thead, tbody);
  wrapper.append(table);
  return wrapper;
}

function renderInventory(body) {
  const product = PRODUCTS.find((item) => item.id === body.product_id);
  const productName = product ? product.name : `Producto ${body.product_id}`;
  const totalUnits = body.plan.reduce((sum, step) => sum + step.order_quantity, 0);
  const unmetTotal = body.plan.reduce((sum, step) => sum + step.unmet_demand, 0);

  invSummary.hidden = false;
  invSummary.replaceChildren(
    summaryTile("Costo del plan optimizado", body.total_cost.toFixed(2)),
    summaryTile("Pedido recomendado", `${totalUnits.toLocaleString("es-PE")} unidades`),
  );

  const meta = document.createElement("p");
  meta.className = "inv-meta";
  const coverage = unmetTotal > 0
    ? `${unmetTotal} unidades quedarían sin atender`
    : "toda la demanda proyectada queda cubierta";
  meta.textContent =
    `La IA predijo la demanda de ${productName} y eligió el plan de menor costo ` +
    `para los próximos ${body.plan.length} días. ${coverage}.`;

  invResult.replaceChildren(
    meta,
    renderInventoryFlow(body.plan),
    renderInventoryTable({ ...body, product_name: productName }),
  );
}

function renderInventoryFlow(steps) {
  const scale = Math.max(
    1,
    ...steps.map((step) => Math.max(step.predicted_demand, step.order_quantity, step.ending_inventory)),
  );
  const flow = document.createElement("div");
  flow.className = "inv-flow";

  const legend = document.createElement("div");
  legend.className = "inv-legend";
  for (const [name, label] of [
    ["demand", "Demanda predicha por IA"],
    ["order", "Pedido recomendado"],
    ["left", "Queda"],
  ]) {
    const item = document.createElement("span");
    const swatch = document.createElement("i");
    swatch.className = name;
    item.append(swatch, document.createTextNode(label));
    legend.append(item);
  }
  if (steps.some((step) => step.unmet_demand > 0)) {
    const item = document.createElement("span");
    const swatch = document.createElement("i");
    swatch.className = "short";
    item.append(swatch, document.createTextNode("Falta"));
    legend.append(item);
  }

  const days = document.createElement("div");
  days.className = "inv-days";
  for (const step of steps) {
    const day = document.createElement("div");
    day.className = "inv-day";
    if (step.order_quantity > 0) day.classList.add("has-order");
    if (step.unmet_demand > 0) day.classList.add("has-unmet");
    day.setAttribute(
      "aria-label",
      `${formatPlanDate(step.date)}: demanda predicha ${step.predicted_demand}, ` +
      `pedido recomendado ${step.order_quantity}, queda ${step.ending_inventory}`,
    );

    const plot = document.createElement("div");
    plot.className = "inv-plot";
    plot.append(
      flowBar("demand", step.predicted_demand, scale),
      flowBar("order", step.order_quantity, scale),
      flowBar("left", step.ending_inventory, scale),
    );

    const label = document.createElement("span");
    label.textContent = formatPlanDate(step.date).split(" ")[0];
    day.append(plot, label);
    days.append(day);
  }

  flow.append(legend, days);
  return flow;
}

function flowBar(kind, value, scale) {
  const bar = document.createElement("i");
  bar.className = `inv-bar ${kind}`;
  const height = value <= 0 ? 2 : Math.max(6, Math.round((value / scale) * 92));
  bar.style.height = `${height}px`;
  return bar;
}

function showInventoryError(message) {
  setInventoryBusy(false);
  invSummary.hidden = true;
  invSummary.replaceChildren();
  invResult.replaceChildren();
  const box = document.createElement("p");
  box.className = "inv-note inv-error";
  box.setAttribute("role", "alert");
  box.textContent = message;
  invResult.append(box);
}

async function loadInventoryPlan() {
  const serial = ++inventorySerial;
  const body = readInventoryForm();
  setInventoryBusy(true);
  invSummary.hidden = true;
  invResult.replaceChildren();
  const loading = document.createElement("p");
  loading.className = "inv-note";
  loading.textContent = "La IA está prediciendo la demanda y buscando el plan de menor costo…";
  invResult.append(loading);

  try {
    const response = await fetch(OPTIMIZE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (serial !== inventorySerial) return;
    if (!response.ok) {
      const detail = payload && typeof payload.detail === "string"
        ? payload.detail
        : "El optimizador no respondió.";
      throw new Error(detail);
    }
    if (!payload || !Array.isArray(payload.plan)) {
      throw new Error("El optimizador devolvió una respuesta inesperada.");
    }
    renderInventory(payload);
  } catch (error) {
    if (serial !== inventorySerial) return;
    showInventoryError(error.message || "No hay conexión con el optimizador.");
  } finally {
    if (serial === inventorySerial) setInventoryBusy(false);
  }
}

async function loadStore(id) {
  const serial = ++requestSerial;
  setBusy(true);
  resetInventory("Selecciona el producto y pulsa «Generar plan con IA» para esta tienda.");
  totalNote.hidden = false;
  startAnalysisStatus();
  if (limeSpark) limeSpark.hidden = true;
  try {
    const response = await fetch(`${DASHBOARD_API_BASE}/api/day-plan?store_id=${id}`);
    const body = await response.json();
    if (serial !== requestSerial) return;
    if (!response.ok) {
      const detail = typeof body.detail === "string" ? body.detail : "El modelo no respondió.";
      throw new Error(detail);
    }
    storeId = id;
    plan = normalizeDayPlan(body);
    selectedIndex = Math.max(0, plan.hours.findIndex((hour) => hour.peak));
    levelFilter = null;
    render();
  } catch (error) {
    if (serial !== requestSerial) return;
    showError(error.message || "No hay conexión con el modelo.");
  } finally {
    if (serial === requestSerial) {
      stopAnalysisStatus();
      setBusy(false);
    }
  }
}

function startAnalysisStatus() {
  stopAnalysisStatus();
  const stages = [
    "Analizando ventas históricas…",
    "Detectando patrones por fecha y hora…",
    "Proyectando la demanda de mañana…",
    "Generando recomendaciones operativas…",
  ];
  let index = 0;
  const paint = () => {
    totalNote.textContent = stages[index];
    bannerCount.textContent = "IA";
    bannerSlot.textContent = "Analizando la jornada";
    bannerText.textContent = stages[index];
    if (bannerChecks) bannerChecks.replaceChildren();
    index = Math.min(index + 1, stages.length - 1);
  };
  paint();
  analysisTimer = window.setInterval(paint, 650);
}

function stopAnalysisStatus() {
  if (analysisTimer != null) {
    window.clearInterval(analysisTimer);
    analysisTimer = null;
  }
}

function onHourKey(event) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowRight" && event.key !== "ArrowUp" && event.key !== "ArrowLeft") return;
  event.preventDefault();
  const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
  moveHour(step);
  if (event.currentTarget === chartEl) return;
  event.currentTarget.querySelector(`[data-index="${selectedIndex}"]`)?.focus();
}

storeButton.addEventListener("click", (event) => {
  event.stopPropagation();
  toggleMenu();
});
storeMenu.addEventListener("click", (event) => event.stopPropagation());
document.addEventListener("click", () => closeMenu());
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMenu();
});

peakCard.addEventListener("click", selectPeak);
peakCard.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    selectPeak();
  }
});

chartEl.addEventListener("click", (event) => {
  const hit = event.target.closest?.("[data-index]");
  if (!hit) return;
  selectHour(Number(hit.dataset.index));
});
chartEl.addEventListener("mousemove", (event) => {
  const hit = event.target.closest?.("[data-index]");
  if (!hit || !plan) {
    hideTip();
    return;
  }
  showTip(Number(hit.dataset.index), event);
});
chartEl.addEventListener("mouseleave", hideTip);
chartEl.addEventListener("keydown", onHourKey);
baristasEl.addEventListener("keydown", onHourKey);
productsEl.addEventListener("keydown", onHourKey);

for (const button of document.querySelectorAll(".legend-btn")) {
  button.addEventListener("click", () => {
    levelFilter = levelFilter === button.dataset.level ? null : button.dataset.level;
    paintFilter();
  });
}

invForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!inventoryBusy) loadInventoryPlan();
});

const askLog = document.querySelector("#ask-log");
const askForm = document.querySelector("#ask-form");
const askInput = document.querySelector("#ask-input");
const askChips = document.querySelector("#ask-chips");

const ASK_CHIPS = [
  "¿A quién llamo?",
  "¿Qué reviso?",
  "¿Qué pido?",
  "Recomiéndame un café",
];

const CHECK_NAMES = { leche: "Leche", cafe: "Café", bolleria: "Bollería" };
const PRODUCT_HINTS = [
  [/scone/, 77],
  [/pastry|boll/, 75],
  [/green|verde/, 47],
  [/black|negro/, 51],
  [/chai/, 57],
  [/chocolate/, 59],
  [/espresso|barista/, 38],
  [/drip|filtrado/, 22],
];

let greetedStore = null;
let askSerial = 0;
let talk = { index: null, topic: null, coffee: null };

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function botRow(node) {
  const row = document.createElement("div");
  row.className = "ask-row";
  const mark = document.createElement("span");
  mark.className = "ask-mark";
  mark.setAttribute("aria-hidden", "true");
  const bubble = document.createElement("div");
  bubble.className = "ask-bubble";
  bubble.append(node);
  row.append(mark, bubble);
  return row;
}

function userRow(text) {
  const row = document.createElement("div");
  row.className = "ask-row is-user";
  const bubble = document.createElement("div");
  bubble.className = "ask-bubble";
  const line = document.createElement("p");
  line.textContent = text;
  bubble.append(line);
  row.append(bubble);
  return row;
}

function pendingRow() {
  const dots = document.createElement("span");
  dots.className = "ask-dots";
  dots.setAttribute("aria-label", "Consultando el modelo");
  for (let index = 0; index < 3; index += 1) dots.append(document.createElement("i"));
  return botRow(dots);
}

function textLine(message) {
  const line = document.createElement("p");
  line.textContent = message;
  return line;
}

function levelMeter(level) {
  return levelPill(level);
}

function hourAt(index) {
  return plan.hours[index].axis.slice(0, 5);
}

function peakIndex() {
  return Math.max(0, plan.hours.findIndex((hour) => hour.peak));
}

function clampHour(index) {
  return Math.max(0, Math.min(plan.hours.length - 1, index));
}

function levelsNamed(index, level) {
  return Object.keys(CHECK_NAMES)
    .filter((key) => plan.hours[index].products[key] === level)
    .map((key) => CHECK_NAMES[key].toLowerCase());
}

function mentionedHours(text) {
  const found = [];
  for (const match of text.matchAll(/\b(\d{1,2})(?::\d{2})?\b/g)) {
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 8);
    if (/^\s*d[ií]as/.test(after)) continue;
    const hour = Number(match[1]);
    const index = plan.hours.findIndex((item) => Number(item.axis.slice(0, 2)) === hour);
    if (index >= 0 && !found.includes(index)) found.push(index);
  }
  return found;
}

function staffFacts(index) {
  const hour = plan.hours[index];
  const box = document.createElement("div");
  box.className = "ask-facts";
  const people = document.createElement("div");
  people.className = "staff";
  const count = document.createElement("strong");
  count.textContent = String(hour.baristas);
  people.append(crew(hour.baristas), count);
  const customers = document.createElement("p");
  customers.className = "ask-customers";
  customers.textContent = `${hour.customers.toLocaleString("es-PE")} clientes`;
  box.append(people, customers);
  return box;
}

function checkFacts(index) {
  const checks = document.createElement("div");
  checks.className = "ask-checks";
  for (const key of ["leche", "cafe", "bolleria"]) {
    const item = document.createElement("span");
    item.append(levelMeter(plan.hours[index].products[key]), document.createTextNode(CHECK_NAMES[key]));
    checks.append(item);
  }
  return checks;
}

function totalFacts() {
  const count = document.createElement("strong");
  count.textContent = plan.total_customers.toLocaleString("es-PE");
  count.style.fontSize = "28px";
  return count;
}

function orderFacts(payload) {
  const days = document.createElement("div");
  days.className = "ask-days";
  for (const step of payload.plan) {
    const day = document.createElement("span");
    if (step.order_quantity > 0) {
      day.className = "is-order";
      day.textContent = `+${step.order_quantity}`;
    } else {
      day.textContent = formatPlanDate(step.date).split(" ")[0];
    }
    days.append(day);
  }
  return days;
}

function coffeeFacts(items) {
  const list = document.createElement("ol");
  list.className = "ask-coffees";
  items.slice(0, 3).forEach((item, index) => {
    const card = document.createElement("li");
    if (index === 0) card.className = "is-near";
    const name = document.createElement("span");
    name.textContent = item.name;
    const price = document.createElement("small");
    price.textContent = `$${Number(item.price).toFixed(2)}`;
    card.append(name, price);
    list.append(card);
  });
  return list;
}

function staffSentence(index, again) {
  const hour = plan.hours[index];
  const when = hourAt(index);
  if (again) {
    const other = index === peakIndex() ? nextBusiest(index) : peakIndex();
    const alt = plan.hours[other];
    return `A las ${when} mantengo ${hour.baristas} personas para ${hour.customers} clientes. La otra franja que miraría es a las ${hourAt(other)}: ahí bastan ${alt.baristas}.`;
  }
  if (hour.peak) {
    return `El golpe de la mañana es a las ${when}. Llegan ${hour.customers} clientes, así que llama a ${hour.baristas}.`;
  }
  const peak = plan.hours[peakIndex()];
  return `A las ${when} espero ${hour.customers} clientes y ${hour.baristas} en barra. El pico sigue siendo a las ${hourAt(peakIndex())}, con ${peak.customers}.`;
}

function nextBusiest(index) {
  let best = index === 0 ? 1 : 0;
  plan.hours.forEach((hour, item) => {
    if (item !== index && hour.customers > plan.hours[best].customers) best = item;
  });
  return best;
}

function joinList(items) {
  if (items.length <= 1) return items[0] || "";
  if (items.length === 2) return `${items[0]} y ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

function checkSentence(index) {
  const when = hourAt(index);
  const reds = levelsNamed(index, "rojo");
  const yellows = levelsNamed(index, "amarillo");
  if (reds.length) {
    const rest = yellows.length ? ` Ten a la vista ${joinList(yellows)}.` : " Lo demás puede esperar.";
    return `Antes de las ${when}, revisa ${joinList(reds)}.${rest}`;
  }
  if (yellows.length) return `A las ${when} no hay nada en rojo. Solo mira ${joinList(yellows)}.`;
  return `A las ${when} ningún insumo pide prioridad. La revisión puede esperar.`;
}

function orderSentence(payload) {
  const product = PRODUCTS.find((item) => item.id === payload.product_id);
  const name = product ? product.name : "ese producto";
  const orders = payload.plan.filter((step) => step.order_quantity > 0);
  const units = orders.reduce((sum, step) => sum + step.order_quantity, 0);
  if (!orders.length) {
    return `Con el stock de ahora, no pediría ${name} en estos ${payload.plan.length} días. Alcanza para la venta estimada.`;
  }
  const first = orders[0];
  const extra = orders.length > 1 ? ` Hay ${orders.length} días con pedido, ${units} unidades en total.` : "";
  return `Para ${name} el primer pedido es ${first.order_quantity} unidades el ${formatPlanDate(first.date)}.${extra} El plan cuesta ${payload.total_cost.toFixed(2)}.`;
}

function coffeeSentence(items) {
  const [first, second] = items;
  if (!second) return `${first.name} es el que más encaja, a $${Number(first.price).toFixed(2)}.`;
  return `${first.name} es el más cercano, a $${Number(first.price).toFixed(2)}. Si no te convence, ${second.name} queda justo al lado.`;
}

function whySentence() {
  const index = talk.index ?? selectedIndex;
  const hour = plan.hours[index];
  if (talk.topic === "check") {
    return `Marco en rojo la hora que concentra más venta que el promedio de la mañana. Por eso, a las ${hourAt(index)}, lo urgente es lo que ves más alto.`;
  }
  if (talk.topic === "coffee" && talk.coffee?.[0]) {
    return `Comparo tu pedido con lo que más se vende en ${storeLabel(storeId)}. ${talk.coffee[0].name} es el vecino más parecido en tipo, precio y hora.`;
  }
  if (talk.topic === "order") {
    return "Pruebo varias formas de pedir y me quedo con la más barata entre comprar, guardar lo que sobra y quedarme sin producto.";
  }
  return `Uso una persona cada 10 clientes, y nunca menos de 2 si hay gente. ${hour.customers} clientes a las ${hourAt(index)} dan ${hour.baristas}.`;
}

function intentOf(text) {
  const q = text.toLowerCase();
  if (/^(hola|buenas|hey|qu[eé] tal)\b/.test(q)) return "hello";
  if (/^(gracias|perfecto|listo|ok|dale|buen[oa])[.!]?$/.test(q)) return "thanks";
  if (/por qu[eé]|c[oó]mo (lo |llegaste|sacaste|calcul)|de d[oó]nde|expl[ií]ca/.test(q)) return "why";
  if (/siguiente hora|la siguiente|una hora despu[eé]s|y despu[eé]s|y luego/.test(q)) return "next";
  if (/hora anterior|la anterior|y antes|una hora antes/.test(q)) return "prev";
  if (/m[aá]s barat|m[aá]s econ[oó]m/.test(q)) return "cheaper";
  if (/el otro|el segundo|otra opci[oó]n/.test(q)) return "other";
  if (/compar|versus|\bvs\b|contra las/.test(q) || mentionedHours(text).length >= 2) return "compare";
  if (/qu[eé] hago|por d[oó]nde empie|qu[eé] primero/.test(q)) return "first";
  if (/(pido|pide|pedir|pedido)/.test(q) && PRODUCT_HINTS.some(([pattern]) => pattern.test(q))) return "order";
  if (/caf[eé]|bebida|recom|latte|mocha|espresso|chocolate|sorpr[eé]nd/.test(q) || /\bt[eé]\b|chai/.test(q)) return "coffee";
  if (/ped|stock|invent|orden|compr|pido|unidades|(?:tengo|quedan)\s+\d+/.test(q)) return "order";
  if (/revis|leche|grano|boller|alerta|rojo|amarillo/.test(q)) return "check";
  if (/barista|personal|llamar|llamo|llama|equipo|qui[eé]n/.test(q)) return "staff";
  if (/total|cu[aá]ntos clientes|cu[aá]nta gente/.test(q)) return "total";
  if (/pico|m[aá]s gente|mas gente|m[aá]s lleno|hora punta/.test(q)) return "peak";
  if (mentionedHours(text).length === 1) return talk.topic === "check" ? "check" : "staff";
  return "unknown";
}

function remember(index, topic) {
  talk.index = index;
  talk.topic = topic;
  selectHour(index);
}

function coffeeFilters(text) {
  const q = text.toLowerCase();
  const filters = {};
  if (/chocolate/.test(q)) filters.category = "Drinking Chocolate";
  else if (/\bt[eé]\b|chai/.test(q)) filters.category = "Tea";
  else if (/grano/.test(q)) filters.category = "Coffee beans";
  else if (/caf[eé]|latte|espresso|mocha/.test(q)) filters.category = "Coffee";
  const price = text.match(/(?:\$|s\/\.?|menos de|hasta|m[aá]ximo|maximo)\s*(\d+(?:[.,]\d+)?)/i);
  if (price) filters.max_price = Number(price[1].replace(",", "."));
  return filters;
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const detail = payload && typeof payload.detail === "string" ? payload.detail : "El asistente no respondió.";
    throw new Error(detail);
  }
  return payload;
}

function applyOrderHints(text) {
  const q = text.toLowerCase();
  for (const [pattern, id] of PRODUCT_HINTS) {
    if (pattern.test(q)) {
      invProduct.value = String(id);
      break;
    }
  }
  const stock = q.match(/(?:stock|tengo|hay|quedan)\s+(\d+)/);
  if (stock) invStock.value = String(clampInteger(stock[1], 0, 999999, 10));
  const days = q.match(/(\d+)\s*d[ií]as/);
  if (days) invHorizon.value = String(clampInteger(days[1], 1, 30, 7));
}

async function loadCoffee(text, extraFilters = {}) {
  const index = talk.index ?? selectedIndex;
  const hour = Number(plan.hours[index].axis.slice(0, 2));
  const payload = await postJson(`${API_BASE}/api/recommend-coffees`, {
    store_id: storeId,
    hour,
    top_k: 3,
    ...coffeeFilters(text),
    ...extraFilters,
  });
  if (!payload || !Array.isArray(payload.recommendations) || !payload.recommendations.length) {
    throw new Error("No encontré un café con eso.");
  }
  talk.coffee = payload.recommendations;
  talk.topic = "coffee";
  return payload.recommendations;
}

async function loadOrder(text) {
  if (inventoryBusy) throw new Error("Espera a que termine el cálculo anterior.");
  applyOrderHints(text);
  setInventoryBusy(true);
  try {
    const body = readInventoryForm();
    const payload = await postJson(OPTIMIZE_URL, body);
    if (!payload || !Array.isArray(payload.plan)) throw new Error("No pude armar el pedido.");
    renderInventory(payload);
    talk.topic = "order";
    return payload;
  } finally {
    setInventoryBusy(false);
  }
}

async function answer(kind, text) {
  if (kind === "hello") {
    const index = peakIndex();
    remember(index, "staff");
    return {
      sentence: `Hola. En ${storeLabel(storeId)} mañana pasan ${plan.total_customers.toLocaleString("es-PE")} clientes entre las 7 y las 2. Yo empezaría por las ${hourAt(index)}.`,
      extra: staffFacts(index),
    };
  }
  if (kind === "thanks") {
    return { sentence: "Cuando quieras vemos otra hora, el pedido o un café.", extra: null };
  }
  if (kind === "why") {
    return { sentence: whySentence(), extra: null };
  }
  if (kind === "unknown") {
    return {
      sentence: `Dime una hora o un producto de ${storeLabel(storeId)}. Por ejemplo: "a las ${hourAt(peakIndex()).slice(0, 2)} qué reviso" o "pide drip con stock 20".`,
      extra: null,
    };
  }
  if (kind === "next" || kind === "prev") {
    const index = clampHour((talk.index ?? selectedIndex) + (kind === "next" ? 1 : -1));
    const topic = talk.topic === "check" ? "check" : "staff";
    remember(index, topic);
    const bridge = kind === "next" ? "Una hora después" : "Una hora antes";
    if (topic === "check") return { sentence: `${bridge}. ${checkSentence(index)}`, extra: checkFacts(index) };
    const hour = plan.hours[index];
    return {
      sentence: `${bridge}, a las ${hourAt(index)}: ${hour.customers} clientes y ${hour.baristas} personas.`,
      extra: staffFacts(index),
    };
  }
  if (kind === "other") {
    if (!talk.coffee || talk.coffee.length < 2) {
      return { sentence: "Pídeme un café primero y te paso la siguiente opción.", extra: null };
    }
    const current = talk.coffee[0];
    const pick = talk.coffee[1];
    const rest = talk.coffee.filter((item) => item.product_id !== pick.product_id);
    talk.coffee = [pick, ...rest];
    return {
      sentence: `Si ${current.name} no te convence, sigue ${pick.name}, a $${Number(pick.price).toFixed(2)}.`,
      extra: coffeeFacts(talk.coffee),
    };
  }
  if (kind === "cheaper") {
    const floor = talk.coffee?.length ? Math.min(...talk.coffee.map((item) => Number(item.price))) : null;
    if (floor != null && floor <= 0.5) {
      return { sentence: "Eso ya es lo más barato que encontré para esta tienda.", extra: coffeeFacts(talk.coffee) };
    }
    try {
      const filters = floor != null ? { max_price: Number((floor - 0.01).toFixed(2)) } : {};
      const items = await loadCoffee(floor != null ? "" : "café", filters);
      const shown = [...items].sort((a, b) => a.price - b.price);
      talk.coffee = shown;
      const lead = shown[0];
      const sentence = floor != null
        ? `Bajo de $${floor.toFixed(2)} y el más cercano es ${lead.name}, a $${Number(lead.price).toFixed(2)}.`
        : `De lo más pedido, ${lead.name} es el más barato, a $${Number(lead.price).toFixed(2)}.`;
      return { sentence, extra: coffeeFacts(shown) };
    } catch {
      return { sentence: "Por debajo de ese precio no me queda otro café parecido.", extra: talk.coffee ? coffeeFacts(talk.coffee) : null };
    }
  }
  if (kind === "compare") {
    const hours = mentionedHours(text);
    const first = hours[0] ?? (talk.index ?? selectedIndex);
    const second = hours[1] ?? peakIndex();
    if (first === second) {
      remember(first, "staff");
      return { sentence: staffSentence(first, false), extra: staffFacts(first) };
    }
    remember(second, "staff");
    const left = plan.hours[first];
    const right = plan.hours[second];
    const heavier = left.customers >= right.customers ? first : second;
    return {
      sentence: `A las ${hourAt(first)} son ${left.customers} clientes y ${left.baristas} personas. A las ${hourAt(second)} son ${right.customers} y ${right.baristas}. Entre las dos, carga más a las ${hourAt(heavier)}.`,
      extra: null,
    };
  }
  if (kind === "first") {
    const index = mentionedHours(text)[0] ?? peakIndex();
    remember(index, "staff");
    const reds = levelsNamed(index, "rojo");
    const review = reds.length ? ` Antes de esa hora, revisa ${joinList(reds)}.` : "";
    return {
      sentence: `Yo empezaría a las ${hourAt(index)}: ${plan.hours[index].baristas} personas en barra.${review}`,
      extra: staffFacts(index),
    };
  }
  if (kind === "order") {
    const payload = await loadOrder(text);
    return { sentence: orderSentence(payload), extra: orderFacts(payload) };
  }
  if (kind === "coffee") {
    const items = await loadCoffee(text);
    return { sentence: coffeeSentence(items), extra: coffeeFacts(items) };
  }
  if (kind === "total") {
    talk.topic = "total";
    return {
      sentence: `Entre las 7 y las 2 sumo ${plan.total_customers.toLocaleString("es-PE")} clientes en ${storeLabel(storeId)}. La hora que más pesa es a las ${hourAt(peakIndex())}.`,
      extra: totalFacts(),
    };
  }
  const index = kind === "peak" ? peakIndex() : (mentionedHours(text)[0] ?? (talk.index ?? selectedIndex));
  if (kind === "check") {
    remember(index, "check");
    return { sentence: checkSentence(index), extra: checkFacts(index) };
  }
  const again = talk.topic === "staff" && talk.index === index && mentionedHours(text).length === 0 && kind !== "peak";
  remember(index, "staff");
  return { sentence: staffSentence(index, again), extra: staffFacts(index) };
}

function scrollAsk() {
  if (askLog) askLog.scrollTop = askLog.scrollHeight;
}

async function typeInto(node, sentence, serial) {
  const words = sentence.split(" ");
  let shown = "";
  for (const word of words) {
    if (serial !== askSerial) return;
    shown = shown ? `${shown} ${word}` : word;
    node.textContent = shown;
    scrollAsk();
    await wait(24);
  }
}

async function reveal(serial, pending, sentence, extra) {
  const box = document.createElement("div");
  const line = document.createElement("p");
  box.append(line);
  if (serial !== askSerial) return;
  pending.replaceWith(botRow(box));
  await typeInto(line, sentence, serial);
  if (serial !== askSerial || !extra) return;
  box.append(extra);
  scrollAsk();
}

async function ask(text) {
  const clean = text.trim();
  if (!clean || !plan || !askLog) return;
  const serial = ++askSerial;
  askLog.append(userRow(clean));
  const pending = pendingRow();
  askLog.append(pending);
  scrollAsk();
  try {
    const result = await answer(intentOf(clean), clean);
    if (serial !== askSerial) return;
    await reveal(serial, pending, result.sentence, result.extra);
  } catch (error) {
    if (serial !== askSerial) return;
    pending.replaceWith(botRow(textLine(error.message || "No pude calcularlo.")));
  }
  scrollAsk();
}

function greetAssistant() {
  if (!askLog || !plan || greetedStore === storeId) return;
  greetedStore = storeId;
  const serial = ++askSerial;
  const index = peakIndex();
  talk = { index, topic: "staff", coffee: null };
  const pending = pendingRow();
  askLog.replaceChildren(pending);
  reveal(serial, pending, staffSentence(index, false), staffFacts(index));
}

if (askChips) {
  for (const label of ASK_CHIPS) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => ask(label));
    askChips.append(button);
  }
}

if (askForm && askInput) {
  askForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = askInput.value;
    if (!text.trim() || !plan) return;
    askInput.value = "";
    ask(text);
  });
}

renderProductOptions();
renderMenu();
loadStore(storeId);
