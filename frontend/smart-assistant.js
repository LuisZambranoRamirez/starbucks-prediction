(() => {
  const log = document.querySelector("#smart-log");
  const form = document.querySelector("#smart-form");
  const input = document.querySelector("#smart-input");
  const prompts = document.querySelector("#smart-prompts");
  const clear = document.querySelector("#smart-clear");

  if (!log || !form || !input || !prompts || !clear) return;

  const state = {
    topic: "overview",
    hourIndex: null,
    lastAnswer: "",
    lastCoffee: null,
    storeId: null,
  };

  const normalize = (value) =>
    value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const hourText = (index) => plan.hours[index].axis.slice(0, 5);
  const peakIndex = () => Math.max(0, plan.hours.findIndex((hour) => hour.peak));
  const currentIndex = () => state.hourIndex ?? peakIndex();

  function joinNatural(items) {
    if (!items.length) return "";
    if (items.length === 1) return items[0];
    return `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`;
  }

  function message(role, text, pending = false) {
    const row = document.createElement("div");
    row.className = `smart-message is-${role}`;
    if (pending) row.classList.add("is-pending");
    const bubble = document.createElement("div");
    bubble.className = "smart-bubble";
    bubble.textContent = text;
    row.append(bubble);
    log.append(row);
    log.scrollTop = log.scrollHeight;
    return row;
  }

  function setFollowups(items) {
    prompts.replaceChildren();
    items.forEach((text) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.addEventListener("click", () => submitQuestion(text));
      prompts.append(button);
    });
  }

  function greeting() {
    if (!plan) return;
    state.storeId = storeId;
    state.topic = "overview";
    state.hourIndex = peakIndex();
    state.lastAnswer = "";
    state.lastCoffee = null;
    log.replaceChildren();

    const peak = plan.hours[state.hourIndex];
    message(
      "assistant",
      `Ya revisé la mañana de ${storeLabel(storeId)}. El momento más exigente será a las ${hourText(state.hourIndex)}, con ${peak.customers} clientes. Puedo ayudarte a convertir eso en un plan.`,
    );
    setFollowups(["Organiza mi mañana", "¿Qué hago primero?", "¿Cuántas personas necesito?"]);
  }

  function hoursIn(text) {
    const result = [];
    for (const match of text.matchAll(/\b(\d{1,2})(?::\d{2})?\b/g)) {
      const value = Number(match[1]);
      const index = plan.hours.findIndex(
        (hour) => Number(hour.axis.slice(0, 2)) === value,
      );
      if (index >= 0 && !result.includes(index)) result.push(index);
    }
    return result;
  }

  function priorities(index) {
    const names = { leche: "la leche", cafe: "el café en grano", bolleria: "la bollería" };
    const products = plan.hours[index].products;
    return {
      urgent: Object.keys(names).filter((key) => products[key] === "rojo").map((key) => names[key]),
      watch: Object.keys(names).filter((key) => products[key] === "amarillo").map((key) => names[key]),
    };
  }

  function overviewAnswer() {
    const peak = plan.hours[peakIndex()];
    const { urgent } = priorities(peakIndex());
    const stock = urgent.length
      ? `Antes, revisa ${joinNatural(urgent)}.`
      : "Los insumos no muestran una alerta crítica en esa franja.";
    state.topic = "overview";
    state.hourIndex = peakIndex();
    return `Empieza preparando el pico de las ${hourText(peakIndex())}: deja ${peak.baristas} personas en barra para ${peak.customers} clientes. ${stock} El resto de la mañana puede operar con menos presión.`;
  }

  function staffAnswer(index) {
    const hour = plan.hours[index];
    state.topic = "staff";
    state.hourIndex = index;
    if (index === peakIndex()) {
      return `Para las ${hourText(index)}, llama a ${hour.baristas} personas. Es el pico: esperamos ${hour.customers} clientes y la recomendación deja aproximadamente una persona por cada 10.`;
    }
    const peak = plan.hours[peakIndex()];
    return `A las ${hourText(index)} necesitas ${hour.baristas} personas para unos ${hour.customers} clientes. Reserva el equipo más completo para las ${hourText(peakIndex())}, cuando sube a ${peak.customers}.`;
  }

  function stockAnswer(index) {
    const { urgent, watch } = priorities(index);
    state.topic = "stock";
    state.hourIndex = index;
    if (urgent.length) {
      const second = watch.length ? ` Después, vigila ${joinNatural(watch)}.` : "";
      return `Antes de las ${hourText(index)}, revisa primero ${joinNatural(urgent)}: es lo que tendrá más presión en esa hora.${second}`;
    }
    if (watch.length) {
      return `A las ${hourText(index)} no hay una alerta roja. Solo mantén a la vista ${joinNatural(watch)}; lo demás puede esperar.`;
    }
    return `A las ${hourText(index)} no detecto ningún insumo urgente. No movería stock solo por esa franja.`;
  }

  function compareAnswer(first, second) {
    const left = plan.hours[first];
    const right = plan.hours[second];
    const busier = left.customers >= right.customers ? first : second;
    state.topic = "compare";
    state.hourIndex = busier;
    return `A las ${hourText(first)} espero ${left.customers} clientes y sugiero ${left.baristas} personas. A las ${hourText(second)}, ${right.customers} clientes y ${right.baristas} personas. Prepararía mejor las ${hourText(busier)}, porque concentra más trabajo.`;
  }

  function whyAnswer() {
    const index = currentIndex();
    const hour = plan.hours[index];
    if (state.topic === "stock") {
      return `Porque comparo el consumo estimado de esa hora con el promedio de la mañana. Lo rojo está claramente por encima; lo amarillo está cerca del límite.`;
    }
    if (state.topic === "coffee" && state.lastCoffee) {
      return `Porque el recomendador compara tipo de bebida, precio y horario con el catálogo de esta tienda. ${state.lastCoffee.name} quedó como la opción más cercana.`;
    }
    if (state.topic === "order") {
      return "Porque el plan prueba distintas cantidades y fechas, y elige la combinación con menor costo entre comprar, almacenar y quedarse sin producto.";
    }
    return `Porque para las ${hourText(index)} se estiman ${hour.customers} clientes. La regla operativa asigna una persona por cada 10 clientes, con un mínimo de dos si la tienda está activa.`;
  }

  function orderBody(text) {
    const q = normalize(text);
    const products = [
      ["scone", 77], ["bolleria", 75], ["pastry", 75], ["chai", 57],
      ["chocolate", 59], ["espresso", 38], ["filtrado", 22], ["drip", 22],
      ["te verde", 47], ["te negro", 51],
    ];
    const selected = products.find(([name]) => q.includes(name));
    const stock = q.match(/(?:stock|tengo|quedan)\s+(\d+)/);
    const days = q.match(/(\d+)\s*dias/);
    return {
      store_id: storeId,
      product_id: selected?.[1] ?? Number(invProduct.value),
      horizon_days: days ? Math.min(30, Math.max(1, Number(days[1]))) : 7,
      initial_inventory: stock ? Number(stock[1]) : Number(invStock.value),
    };
  }

  async function orderAnswer(text) {
    const body = orderBody(text);
    const response = await fetch(OPTIMIZE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || "No pude calcular el pedido.");

    const product = PRODUCTS.find((item) => item.id === payload.product_id);
    const orders = payload.plan.filter((day) => day.order_quantity > 0);
    const total = orders.reduce((sum, day) => sum + day.order_quantity, 0);
    state.topic = "order";
    if (!orders.length) {
      return `Con ${body.initial_inventory} unidades de ${product?.name || "ese producto"}, no compraría más durante los próximos ${body.horizon_days} días. El stock alcanza para la demanda estimada.`;
    }
    const first = orders[0];
    return `Pediría ${first.order_quantity} unidades de ${product?.name || "ese producto"} el ${formatPlanDate(first.date)}. En ${body.horizon_days} días serían ${total} unidades en total, con un costo estimado de ${payload.total_cost.toFixed(2)}.`;
  }

  async function coffeeAnswer(text) {
    const q = normalize(text);
    const category = q.includes("chocolate")
      ? "Drinking Chocolate"
      : q.includes("te")
        ? "Tea"
        : "Coffee";
    const price = q.match(/(?:menos de|hasta|maximo|\$)\s*(\d+(?:[.,]\d+)?)/);
    const body = {
      store_id: storeId,
      hour: Number(plan.hours[currentIndex()].axis.slice(0, 2)),
      category,
      top_k: 3,
    };
    if (price) body.max_price = Number(price[1].replace(",", "."));

    const response = await fetch(`${API_BASE}/api/recommend-coffees`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || "No encontré una opción.");

    const [first, second] = payload.recommendations;
    state.topic = "coffee";
    state.lastCoffee = first;
    return second
      ? `Te recomiendo ${first.name} por $${first.price.toFixed(2)}. Encaja mejor con esa hora y tu preferencia. Como segunda opción, ${second.name} por $${second.price.toFixed(2)}.`
      : `Te recomiendo ${first.name} por $${first.price.toFixed(2)}. Es la opción que mejor encaja con lo que pediste.`;
  }

  function firstStepAnswer() {
    const index = peakIndex();
    const { urgent, watch } = priorities(index);
    state.topic = "stock";
    state.hourIndex = index;
    if (urgent.length) {
      return `Lo primero es el stock: antes de las ${hourText(index)}, revisa ${joinNatural(urgent)}. Después deja ${plan.hours[index].baristas} personas en barra para el pico.`;
    }
    if (watch.length) {
      return `Empieza por vigilar ${joinNatural(watch)} a las ${hourText(index)}. No hay alerta roja, así que el siguiente paso es confirmar ${plan.hours[index].baristas} personas en barra.`;
    }
    return `No hay insumos urgentes. Lo primero es confirmar ${plan.hours[index].baristas} personas para el pico de las ${hourText(index)}.`;
  }

  async function buildAnswer(question) {
    const q = normalize(question);
    const hours = hoursIn(q);

    if (/por que|como lo calcul|de donde sale|explica/.test(q)) return whyAnswer();
    if (/organiza|planifica|resumen|toda la manana/.test(q)) return overviewAnswer();
    if (/compara| versus | vs /.test(` ${q} `) || hours.length > 1) {
      return compareAnswer(hours[0] ?? currentIndex(), hours[1] ?? peakIndex());
    }
    if (/siguiente|una hora despues|luego/.test(q)) {
      const next = Math.min(plan.hours.length - 1, currentIndex() + 1);
      return state.topic === "stock" ? stockAnswer(next) : staffAnswer(next);
    }
    if (/anterior|una hora antes/.test(q)) {
      const previous = Math.max(0, currentIndex() - 1);
      return state.topic === "stock" ? stockAnswer(previous) : staffAnswer(previous);
    }
    // Stock before "primero", so "¿Qué reviso primero?" never repeats the overview.
    if (
      (/revis[oa]|insumo|leche|bolleria|grano|alerta/.test(q) || /que reviso/.test(q))
      && !/pide|pedido|compr/.test(q)
    ) {
      return stockAnswer(hours[0] ?? currentIndex());
    }
    if (/por donde empiezo|que hago primero|que hago\b/.test(q)) return firstStepAnswer();
    if (/pide|pedido|comprar|inventario|tengo \d+|quedan \d+|stock \d+/.test(q)) return orderAnswer(q);
    if (/cafe|bebida|recomienda|chocolate|\bte\b/.test(q)) return coffeeAnswer(q);
    if (/persona|barista|equipo|llam|cuanta gente/.test(q)) return staffAnswer(hours[0] ?? currentIndex());
    if (/pico|hora mas fuerte|hora punta|mas trabajo/.test(q)) return staffAnswer(peakIndex());
    if (hours.length) return staffAnswer(hours[0]);
    if (/hola|buenas|hey/.test(q)) return "Hola. Ya tengo cargado el pronóstico de la tienda. Dime qué decisión necesitas tomar y te respondo con los números de mañana.";
    if (/gracias|perfecto|listo|entiendo/.test(q)) return "Bien. Si cambias una hora, el stock o el producto, vuelvo a calcularlo contigo.";
    return "Puedo ayudarte con decisiones concretas de esta tienda: personal por hora, insumos urgentes, pedidos de inventario o una recomendación de café. Dime qué necesitas decidir.";
  }

  function followups() {
    if (state.topic === "staff") return ["¿Por qué ese número?", "¿Y una hora después?", "¿Qué reviso en esa hora?"];
    if (state.topic === "stock") return ["¿Por qué está en rojo?", "¿Y una hora después?", "¿Cuántas personas necesito?"];
    if (state.topic === "order") return ["¿Por qué ese pedido?", "¿Qué pasa si tengo stock 20?", "Calcula otro producto"];
    if (state.topic === "coffee") return ["¿Por qué ese café?", "Dame uno por menos de $4", "Recomiéndame un té"];
    return ["¿Cuántas personas necesito?", "¿Qué reviso primero?", "Recomiéndame un café"];
  }

  async function submitQuestion(text) {
    const question = text.trim();
    if (!question || !plan) return;
    if (state.storeId !== storeId) greeting();

    message("user", question);
    const pending = message("assistant", "Pensando…", true);
    input.value = "";
    input.disabled = true;

    try {
      let answer = await buildAnswer(question);
      // Never paste the same reply again; escalate to the next concrete decision.
      if (answer === state.lastAnswer) {
        if (state.topic === "overview" || state.topic === "stock") {
          answer = staffAnswer(currentIndex());
        } else if (state.topic === "staff") {
          answer = stockAnswer(currentIndex());
        } else {
          answer = "Dime otra hora, otro producto o cuánto stock tienes y lo recalculo.";
        }
      }
      state.lastAnswer = answer;
      pending.querySelector(".smart-bubble").textContent = answer;
      pending.classList.remove("is-pending");
      setFollowups(followups());
    } catch (error) {
      pending.querySelector(".smart-bubble").textContent =
        error.message || "No pude calcularlo. Prueba con otra forma de pedirlo.";
      pending.classList.remove("is-pending");
    } finally {
      input.disabled = false;
      input.focus();
      log.scrollTop = log.scrollHeight;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submitQuestion(input.value);
  });
  clear.addEventListener("click", greeting);

  const ready = window.setInterval(() => {
    if (typeof plan !== "undefined" && plan) {
      window.clearInterval(ready);
      greeting();
    }
  }, 100);
})();
