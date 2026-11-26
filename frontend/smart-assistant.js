(() => {
  const log = document.querySelector("#smart-log");
  const form = document.querySelector("#smart-form");
  const input = document.querySelector("#smart-input");
  const prompts = document.querySelector("#smart-prompts");
  const clear = document.querySelector("#smart-clear");

  if (!log || !form || !input || !prompts || !clear) return;

  const history = [];
  let knownStore = null;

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

  function planHours() {
    return plan.hours.map((hour) => ({
      time: hour.axis.slice(0, 5),
      customers: hour.customers,
      baristas: hour.baristas,
      peak: hour.peak,
      leche: hour.products.leche,
      cafe: hour.products.cafe,
      bolleria: hour.products.bolleria,
    }));
  }

  function greeting() {
    if (!plan) return;
    knownStore = storeId;
    history.length = 0;
    log.replaceChildren();
    const peak = plan.hours.find((hour) => hour.peak) || plan.hours[0];
    const text = `Ya tengo la mañana de ${storeLabel(storeId)}. Pregúntame lo que necesites decidir.`;
    history.push({ role: "assistant", content: text });
    message("assistant", text);
    setFollowups([
      `¿Qué pasa a las ${peak.axis.slice(0, 5)}?`,
      "¿Por dónde empiezo?",
      "¿Qué insumo miro primero?",
    ]);
  }

  async function submitQuestion(text) {
    const question = text.trim();
    if (!question || !plan) return;
    if (knownStore !== storeId) greeting();

    message("user", question);
    history.push({ role: "user", content: question });
    const pending = message("assistant", "Pensando…", true);
    input.value = "";
    input.disabled = true;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          store_name: storeLabel(storeId),
          messages: history.slice(-8),
          hours: planHours(),
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = payload && typeof payload.detail === "string"
          ? payload.detail
          : "No pude responder ahora.";
        throw new Error(detail);
      }
      const reply = payload && payload.reply ? payload.reply.trim() : "";
      if (!reply) throw new Error("La respuesta llegó vacía.");
      history.push({ role: "assistant", content: reply });
      pending.querySelector(".smart-bubble").textContent = reply;
      pending.classList.remove("is-pending");
      setFollowups(["¿Por qué?", "¿Y la hora siguiente?", "¿Qué insumo reviso?"]);
    } catch (error) {
      history.pop();
      pending.querySelector(".smart-bubble").textContent =
        error.message || "No pude responder. Pregúntame de otra forma.";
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
