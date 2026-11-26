from fastapi import APIRouter, HTTPException

from app.schemas.chat_schema import ChatRequest, ChatResponse
from app.services.chat_service import reply_to
from app.utils.errors import AnalysisError

router = APIRouter(tags=["Asistente"])


@router.post("/chat", response_model=ChatResponse)
def chat(request: ChatRequest):
    """Responde la conversación de la tienda con el plan ya calculado."""
    try:
        return ChatResponse(reply=reply_to(request))
    except AnalysisError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
