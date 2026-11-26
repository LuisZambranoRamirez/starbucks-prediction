const STORE_LABELS = {
  3: "Tienda San Isidro",
  5: "Lower Manhattan",
  8: "Hell's Kitchen",
};

const CATEGORY_LABELS = {
  Coffee: "Café",
  "Coffee beans": "Café en grano",
  Tea: "Té",
  "Drinking Chocolate": "Chocolate",
};

const CATEGORY_ICON = {
  "": ["M12 3v3", "M12 18v3", "M3 12h3", "M18 12h3", "M6 6l2 2", "M16 16l2 2", "M18 6l-2 2", "M8 16l-2 2"],
  Coffee: ["M6 10h9v5.5a3.2 3.2 0 0 1-3.2 3.2h-2.6A3.2 3.2 0 0 1 6 15.5V10z", "M15 11.2h1.6a2 2 0 0 1 0 4H15", "M8.2 6.2c.2 1.2.8 1.2.8 2.2", "M11.2 5.6c.2 1.2.8 1.2.8 2.2"],
  "Coffee beans": ["M8.2 16.2c-2.4-1.6-2.6-6 .4-8.2 2.2 2.6 2.4 6.2-.4 8.2z", "M14.4 17c-2.2-1.2-3.2-5.2-.2-8.4 2.8 2.2 3.2 6.2.2 8.4z"],
  Tea: ["M12 19.5C8 16.2 6 12.2 6 8.2c4.6.8 7.4 3.6 8.4 7.4-1.2 1.8-2 2.8-2.4 3.9z", "M12 19.5c2.2-3.6 2.2-7.4 1-11.2"],
  "Drinking Chocolate": ["M7 8.5h10v8.2a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3V8.5z", "M7 12.5h10", "M12 8.5v11.2"],
};

const CATEGORY_HINTS = {
  Coffee: "Espresso, latte, filtrado",
  "Coffee beans": "Para llevar a casa",
  Tea: "Negro, verde, chai",
  "Drinking Chocolate": "Chocolate caliente",
};

const TYPE_LABELS = {
  "Barista Espresso": "Espresso y leche",
  "Drip coffee": "Café filtrado",
  "Gourmet brewed coffee": "Café gourmet",
  "Organic brewed coffee": "Café orgánico",
  "Premium brewed coffee": "Café premium",
  "Espresso Beans": "Granos espresso",
  "Gourmet Beans": "Granos gourmet",
  "Green beans": "Granos verdes",
  "House blend Beans": "Mezcla de la casa",
  "Organic Beans": "Granos orgánicos",
  "Premium Beans": "Granos premium",
  "Brewed Black tea": "Té negro",
  "Brewed Chai tea": "Té chai",
  "Brewed Green tea": "Té verde",
  "Brewed herbal tea": "Té herbal",
  "Hot chocolate": "Chocolate caliente",
};

const HOUR_LABELS = {
  8: "Mañana",
  14: "Tarde",
  19: "Noche",
};

const params = new URLSearchParams(window.location.search);
const storeId = Number(params.get("store_id")) || 3;
const storeLabel = STORE_LABELS[storeId] || `Tienda ${storeId}`;

const form = document.querySelector("#rec-form");
const categoriesEl = document.querySelector("#rec-categories");
const typeSelect = document.querySelector("#rec-type");
const hourSelect = document.querySelector("#rec-hour");
const budgetInput = document.querySelector("#rec-budget");
const seedSelect = document.querySelector("#rec-seed");
const submitButton = document.querySelector("#rec-submit");
const resultsEl = document.querySelector("#rec-results");
const storeEl = document.querySelector("#rec-store");

let options = null;
let selectedCategory = "";
let busy = false;
let requestSerial = 0;

// Crea nodos con clase y texto sin usar innerHTML.
function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== "") node.textContent = text;
  return node;
}

function categoryLabel(value) {
  return CATEGORY_LABELS[value] || value;
}

function typeLabel(value) {
  return TYPE_LABELS[value] || value;
}

function hourLabel(value) {
  return HOUR_LABELS[value] || `${value}:00`;
}

function icon(paths) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("rec-icon");
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
  }
  return svg;
}

function formatPrice(value) {
  return `$${Number(value).toFixed(2)}`;
}

function errorMessage(payload, fallback) {
  if (payload && typeof payload.detail === "string") return payload.detail;
  if (payload && Array.isArray(payload.detail)) {
    const messages = payload.detail.map((item) => item.msg).filter(Boolean);
    if (messages.length) return messages.join(" ");
  }
  return fallback;
}

function setDefaultHour() {
  const currentHour = new Date().getHours();
  hourSelect.value = currentHour < 12 ? "8" : currentHour < 18 ? "14" : "19";
}

function setBusy(isBusy) {
  busy = isBusy;
  submitButton.disabled = isBusy || !options;
  submitButton.textContent = isBusy ? "La IA está comparando…" : "Recomendar con IA";
  form.setAttribute("aria-busy", String(isBusy));
  resultsEl.setAttribute("aria-busy", String(isBusy));
}

function updateCategoryButtons() {
  for (const button of categoriesEl.querySelectorAll(".rec-choice")) {
    button.setAttribute("aria-pressed", String(button.dataset.category === selectedCategory));
  }
}

function renderTypeOptions() {
  typeSelect.replaceChildren(new Option("Cualquiera", ""));

  if (!selectedCategory || !options) {
    typeSelect.disabled = true;
    return;
  }

  typeSelect.disabled = false;
  const types = options.types_by_category[selectedCategory] || [];
  for (const type of types) {
    typeSelect.append(new Option(typeLabel(type), type));
  }
}

function selectCategory(value) {
  selectedCategory = value;
  seedSelect.value = "";
  updateCategoryButtons();
  renderTypeOptions();
}

function renderCategories() {
  if (!options) return;

  const choices = [
    {
      value: "",
      label: "No sé, sorpréndeme",
      hint: "Lo más pedido de la tienda",
    },
    ...options.categories.map((category) => ({
      value: category,
      label: categoryLabel(category),
      hint: CATEGORY_HINTS[category] || "Opciones disponibles",
    })),
  ];

  const buttons = choices.map((choice) => {
    const button = el("button", "rec-choice");
    button.type = "button";
    button.dataset.category = choice.value;
    button.setAttribute("aria-pressed", String(choice.value === selectedCategory));
    button.append(
      icon(CATEGORY_ICON[choice.value] || CATEGORY_ICON[""]),
      el("span", "rec-choice-label", choice.label),
      el("span", "rec-choice-hint", choice.hint),
    );
    button.addEventListener("click", () => selectCategory(choice.value));
    return button;
  });

  categoriesEl.replaceChildren(...buttons);
}

function renderSeedOptions() {
  seedSelect.replaceChildren(new Option("Ninguno", ""));

  if (!options) return;

  for (const product of options.products) {
    const label = `${product.name} · ${typeLabel(product.product_type)} · ${formatPrice(product.price)}`;
    seedSelect.append(new Option(label, String(product.product_id)));
  }
}

function showLoading() {
  const box = el("div", "rec-loading-box knn-loading");
  box.setAttribute("aria-label", "Buscando cafés parecidos");
  const query = el("span", "knn-load-query");
  const links = el("span", "knn-load-links");
  for (let index = 0; index < 5; index += 1) links.append(el("i"));
  const status = el("p", "sr-only", "Buscando cafés parecidos…");
  box.append(query, links, status);
  resultsEl.replaceChildren(box);
}

function showError(message) {
  const box = el("div", "rec-error");
  box.setAttribute("role", "alert");
  box.append(
    el("strong", "", "No pudimos obtener recomendaciones."),
    el("p", "", message),
  );
  resultsEl.replaceChildren(box);
}

function seedLabel(seedId) {
  const product = options?.products?.find((item) => item.product_id === seedId);
  if (!product) return "Tu café";
  return product.name.replace(/ (Sm|Rg|Lg)$/, "");
}

function queryTitle(payload) {
  if (payload.strategy === "seed") return seedLabel(payload.filters?.seed_product_id);
  if (payload.strategy === "preferences") {
    if (payload.filters?.product_type) return typeLabel(payload.filters.product_type);
    if (payload.filters?.category) return categoryLabel(payload.filters.category);
    return "Tu tope";
  }
  return "Lo más pedido";
}

function queryIcon(payload) {
  if (payload.strategy === "seed") return CATEGORY_ICON.Coffee;
  return CATEGORY_ICON[payload.filters?.category || ""] || CATEGORY_ICON[""];
}

function closeness(item, index, total, maxPopularity) {
  if (item.similarity != null) return Math.max(0, Math.min(1, item.similarity));
  if (maxPopularity > 0) return item.popularity / maxPopularity;
  return 1 - index / Math.max(total, 1);
}

function renderNeighbor(item, index, total, maxPopularity) {
  const near = closeness(item, index, total, maxPopularity);
  const percent = Math.round(near * 100);
  const row = el("li", "knn-neighbor");
  row.style.setProperty("--sim", near.toFixed(3));
  row.setAttribute(
    "aria-label",
    index === 0 ? `${item.name}, ${formatPrice(item.price)}, el más cercano` : `${item.name}, ${formatPrice(item.price)}`,
  );

  const link = el("span", "knn-link");
  link.setAttribute("aria-hidden", "true");

  const card = el("div", "knn-drink");
  const match = el(
    "span",
    item.similarity == null ? "knn-match is-popular" : "knn-match",
    item.similarity == null ? "Popular a esta hora" : `${percent}% compatible`,
  );
  const name = el("strong", "knn-name", item.name);
  const price = el("span", "knn-price", formatPrice(item.price));
  const reason = el("span", "knn-reason", item.reason || "Coincide con tu elección");
  card.append(match, name, price, reason);

  if (item.similarity == null && maxPopularity > 0) {
    const cups = el("span", "knn-cups");
    cups.setAttribute("aria-hidden", "true");
    const count = Math.max(1, Math.round((item.popularity / maxPopularity) * 5));
    for (let cup = 0; cup < count; cup += 1) cups.append(el("i"));
    card.append(cups);
  }

  row.append(link, card);
  return row;
}

function resetRecommender() {
  selectedCategory = "";
  budgetInput.value = "";
  seedSelect.value = "";
  updateCategoryButtons();
  renderTypeOptions();
  resultsEl.replaceChildren(
    el("p", "rec-empty", "Elige una opción y pulsa «Recomendar con IA». Abajo aparecen hasta 5 bebidas parecidas."),
  );
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderRecommendations(payload) {
  if (!payload || !Array.isArray(payload.recommendations)) {
    throw new Error("El recomendador devolvió una respuesta inesperada.");
  }

  if (!payload.recommendations.length) {
    showError("No encontramos cafés con esos filtros. Probá con otra preferencia.");
    return;
  }

  const titles = {
    seed: "La IA encontró los más parecidos",
    preferences: "La IA eligió para tu preferencia",
    popular: "La IA priorizó lo más pedido a esta hora",
  };
  const explanations = {
    seed: "Comparamos tipo, precio y hábitos de consumo para ordenar las opciones por cercanía.",
    preferences: "Comparamos tu selección con el catálogo y ordenamos las coincidencias más cercanas.",
    popular: "Sin una referencia, priorizamos la popularidad histórica en esta franja.",
  };

  const header = el("div", "rec-results-head");
  const copy = el("div");
  copy.append(
    el("h2", "", titles[payload.strategy] || "Recomendaciones para vos"),
    el(
      "p",
      "",
      `${explanations[payload.strategy] || "Recomendaciones calculadas con los datos de la tienda"} ` +
      `${storeLabel} · ${hourLabel(payload.hour)} · ${payload.recommendations.length} opciones`,
    ),
  );
  header.append(copy);

  const map = el("div", "knn");
  const query = el("div", "knn-query");
  const when = el("em", "", hourLabel(payload.hour));
  query.append(icon(queryIcon(payload)), el("strong", "", queryTitle(payload)), when);
  if (payload.filters?.max_price != null) {
    query.append(el("span", "knn-budget", formatPrice(payload.filters.max_price)));
  }

  const list = el("ol", "knn-list");
  const maxPopularity = Math.max(...payload.recommendations.map((item) => item.popularity), 1);
  payload.recommendations.forEach((item, index) => {
    list.append(renderNeighbor(item, index, payload.recommendations.length, maxPopularity));
  });
  map.append(query, list);

  const reset = el("button", "rec-reset", "Volver a empezar");
  reset.type = "button";
  reset.addEventListener("click", resetRecommender);

  resultsEl.replaceChildren(header, map, reset);
}

function readForm() {
  const rawBudget = budgetInput.value.trim();
  const budget = rawBudget === "" ? null : Number(rawBudget);
  const maxPrice = budget != null && Number.isFinite(budget) && budget >= 0 ? budget : null;

  return {
    store_id: storeId,
    hour: Number(hourSelect.value),
    category: selectedCategory || null,
    product_type: typeSelect.value || null,
    max_price: maxPrice,
    seed_product_id: seedSelect.value ? Number(seedSelect.value) : null,
    top_k: 5,
  };
}

async function loadOptions() {
  try {
    const response = await fetch(`/api/coffee-options?store_id=${storeId}`);
    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(errorMessage(payload, "No se pudo cargar el catálogo."));
    }

    options = payload;
    storeEl.textContent = storeLabel;
    renderCategories();
    renderTypeOptions();
    renderSeedOptions();
    seedSelect.disabled = false;
    setBusy(false);
  } catch (error) {
    submitButton.disabled = true;
    categoriesEl.replaceChildren(
      el("p", "rec-empty", "No se pudieron cargar las opciones."),
    );
    showError(error.message || "No hay conexión con el catálogo.");
  }
}

async function loadRecommendations() {
  if (!options || busy) return;

  const serial = ++requestSerial;
  const body = readForm();
  setBusy(true);
  showLoading();

  try {
    const response = await fetch("/api/recommend-coffees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null);

    if (serial !== requestSerial) return;
    if (!response.ok) {
      throw new Error(errorMessage(payload, "El recomendador no respondió."));
    }

    renderRecommendations(payload);
  } catch (error) {
    if (serial !== requestSerial) return;
    showError(error.message || "No hay conexión con el recomendador.");
  } finally {
    if (serial === requestSerial) setBusy(false);
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  loadRecommendations();
});

seedSelect.addEventListener("change", () => {
  if (!seedSelect.value) return;
  selectedCategory = "";
  updateCategoryButtons();
  renderTypeOptions();
});

setDefaultHour();
storeEl.textContent = storeLabel;
seedSelect.disabled = true;
typeSelect.disabled = true;
loadOptions();
