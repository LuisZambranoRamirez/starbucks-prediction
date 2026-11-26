from pydantic import BaseModel, Field


class ChatTurn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=800)


class HourFact(BaseModel):
    time: str = Field(max_length=8)
    customers: int = Field(ge=0)
    baristas: int = Field(ge=0)
    peak: bool = False
    leche: str = Field(max_length=12)
    cafe: str = Field(max_length=12)
    bolleria: str = Field(max_length=12)


class ChatRequest(BaseModel):
    store_name: str = Field(min_length=1, max_length=80)
    messages: list[ChatTurn] = Field(min_length=1, max_length=12)
    hours: list[HourFact] = Field(min_length=1, max_length=16)


class ChatResponse(BaseModel):
    reply: str
