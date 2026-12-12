"""WebSocket message contract (/ai/ws). Every message is validated here before it is sent.

Privacy: opaque person_id only. There is no field for a name, a relationship or an
embedding, and extra fields are forbidden, so they cannot leak by mistake.
"""
from __future__ import annotations

from typing import Annotated, Literal, Union

from pydantic import BaseModel, ConfigDict, Field

Unit = Annotated[float, Field(ge=0.0, le=1.0)]
# [x1, y1, x2, y2] normalized 0..1 relative to the processed frame
BBox = Annotated[list[Unit], Field(min_length=4, max_length=4)]
PersonId = Annotated[str, Field(min_length=1, max_length=128)]


class _Message(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class FaceEvent(_Message):
    type: Literal["face"] = "face"
    person_id: PersonId
    confidence: Unit
    time: float  # unix seconds
    bbox: BBox


class VoiceEvent(_Message):
    type: Literal["voice"] = "voice"
    person_id: PersonId
    confidence: Unit
    time: float


class TrackItem(_Message):
    track_id: int
    status: Literal["pending", "known", "unknown"]
    person_id: PersonId | None  # set only when status == "known"
    bbox: BBox


class TracksMessage(_Message):
    """Every processed frame: all faces in view, so the app can draw a box for each."""

    type: Literal["tracks"] = "tracks"
    time: float
    tracks: list[TrackItem]


Message = Union[FaceEvent, VoiceEvent, TracksMessage]


def clamp_bbox(bbox, width: int, height: int) -> list[float]:
    """Pixel box of a width x height frame -> normalized [x1, y1, x2, y2], clamped to 0..1."""
    x1, y1, x2, y2 = (float(v) for v in bbox)
    norm = [x1 / width, y1 / height, x2 / width, y2 / height]
    return [round(min(max(v, 0.0), 1.0), 4) for v in norm]
