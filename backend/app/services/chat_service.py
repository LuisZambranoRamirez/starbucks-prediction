import json
import os
import re
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

from app.schemas.chat_schema import ChatRequest, HourFact

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
DEFAULT_MODEL = "openai/gpt-oss-120b"


def _load_env_file() -> None:
    path = Path(__file__).resolve().parents[2] / ".env"
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        name = name.strip()
        value = value.strip().strip('"').strip("'")
        if name and name not in os.environ:
            os.environ[name] = value


_load_env_file()

SYSTEM = """Eres el asistente de turno de una cafetería. Hablas en español, en una o dos frases, y contestas solo la última pregunta.

Reglas de los datos:
- Personal: una persona cada 10 clientes, mínimo dos si hay clientes. "Llamar personas" significa cuántos baristas asignar, y la respuesta debe decir ese número.
- Insumos: verde está listo, amarillo hay que vigilarlo, rojo hay que revisarlo.
- No inventes clientes, baristas ni productos.

Conversación:
- No repitas el mensaje anterior ni vuelvas a decir las mismas cifras.
- Si preguntan por qué, explica la razón y no dictes otra vez la recomendación.
"""


def _plain(text: str) -> str:
    normalized = unicodedata.normalize("NFD", text.lower())
    return "".join(char for char in normalized if unicodedata.category(char) != "Mn")


def _facts(request: ChatRequest) -> str:
    lines = [f"Tienda: {request.store_name}"]
    for hour in request.hours:
        mark = " Pico." if hour.peak else ""
        lines.append(
            f"{hour.time}: {hour.customers} clientes, {hour.baristas} baristas. "
            f"Leche {hour.leche}, café {hour.cafe}, bollería {hour.bolleria}.{mark}"
        )
    return "\n".join(lines)


def _words(text: str) -> set[str]:
    return {word for word in _plain(text).split() if len(word) > 3}


def _repeats(candidate: str, previous: str) -> bool:
    left = _words(candidate)
    right = _words(previous)
    if not left or not right:
        return False
    return len(left & right) / len(left) >= 0.72


def _message_text(message: dict) -> str:
    content = message.get("content")
    if isinstance(content, str) and content.strip():
        return content.strip()
    return ""


def _post_json(url: str, payload: dict, headers: dict, timeout: int) -> dict | None:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers=headers,
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode())
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        return None


def _complete(messages: list[dict]) -> str:
    api_key = os.environ.get("GROQ_API_KEY", "").strip()
    if not api_key:
        return ""
    model = os.environ.get("GROQ_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL
    remote = _post_json(
        GROQ_URL,
        {
            "model": model,
            "messages": messages,
            "temperature": 0.4,
            "max_tokens": 300,
            "reasoning_effort": "low",
            "stream": False,
        },
        {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "User-Agent": "herr-prot/1.0",
        },
        timeout=20,
    )
    if not remote:
        return ""
    try:
        return _message_text(remote["choices"][0]["message"])
    except (KeyError, IndexError, TypeError):
        return ""


def _hour_from_text(request: ChatRequest, text: str) -> HourFact | None:
    match = re.search(r"\b(\d{1,2})(?::\d{2})?\b", _plain(text))
    if not match:
        return None
    hour = int(match.group(1))
    for item in request.hours:
        if int(item.time.split(":")[0]) == hour:
            return item
    return None


def _focus(request: ChatRequest) -> HourFact:
    question = request.messages[-1].content
    found = _hour_from_text(request, question)
    if found:
        return found
    for turn in reversed(request.messages[:-1]):
        found = _hour_from_text(request, turn.content)
        if found:
            return found
    return next((hour for hour in request.hours if hour.peak), request.hours[0])


def _local_reply(request: ChatRequest) -> str:
    question = _plain(request.messages[-1].content)
    hour = _focus(request)
    alerts = [
        name
        for name, level in (
            ("la leche", hour.leche),
            ("el café", hour.cafe),
            ("la bollería", hour.bolleria),
        )
        if level in {"amarillo", "rojo"}
    ]
    if re.search(r"por que|porque|como sale|de donde", question):
        if re.search(r"leche|insumo|rojo|amarillo|bolleria|cafe", question):
            return "El color compara esa hora con el promedio de la mañana: rojo queda por encima y amarillo está cerca."
        return "El personal sale de dividir los clientes de esa hora entre 10 y redondear hacia arriba, sin dejar la barra en una sola persona."
    if re.search(r"siguiente|despues|luego", question):
        index = request.hours.index(hour)
        nxt = request.hours[min(index + 1, len(request.hours) - 1)]
        return f"A las {nxt.time} el modelo espera {nxt.customers} clientes, así que la barra queda en {nxt.baristas}."
    if re.search(r"insumo|leche|grano|bolleria|revis", question):
        if not alerts:
            return f"A las {hour.time} no hay un insumo por encima del promedio de la mañana."
        return f"A las {hour.time} miraría primero {' y '.join(alerts)}."
    if re.search(r"empiez|primero|hago", question):
        return f"Empezaría por las {hour.time}, que es donde el modelo concentra más trabajo."
    return (
        f"A las {hour.time} el modelo espera {hour.customers} clientes "
        f"y deja {hour.baristas} personas en barra."
    )


def reply_to(request: ChatRequest) -> str:
    history = [
        {"role": turn.role, "content": turn.content.strip()}
        for turn in request.messages[-8:]
    ]
    messages = [
        {"role": "system", "content": SYSTEM},
        {"role": "system", "content": _facts(request)},
        *history,
    ]
    reply = _complete(messages)
    previous = next(
        (turn.content for turn in reversed(request.messages) if turn.role == "assistant"),
        "",
    )
    if not reply or (previous and _repeats(reply, previous)):
        reply = _local_reply(request)
    return reply
