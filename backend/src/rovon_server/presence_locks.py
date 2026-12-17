"""Soft presence pruning and participant serialization helpers."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .database import CuratedEpisode, EpisodePresence, User
from .models import PresenceMode, PresenceParticipant
from .profile import build_avatar_url

PRESENCE_LEASE_TTL_S = 45
PRESENCE_MODE_EDITING: PresenceMode = "editing"
PRESENCE_MODE_VIEWING: PresenceMode = "viewing"


def as_utc_iso(dt: datetime) -> str:
    """Format a datetime as an ISO-8601 UTC timestamp string."""
    utc_dt = dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)
    return utc_dt.isoformat()


def parse_episode_uuid(raw_id: str | uuid.UUID | None) -> uuid.UUID | None:
    """Parse an optional episode UUID string, returning ``None`` when blank or invalid."""
    if raw_id is None:
        return None
    if isinstance(raw_id, uuid.UUID):
        return raw_id
    cleaned = str(raw_id).strip()
    if not cleaned:
        return None
    try:
        return uuid.UUID(cleaned)
    except ValueError:
        return None


def prune_expired_presence(
    db: Session,
    *,
    dataset_id: str | None = None,
    episode_ids: Sequence[uuid.UUID] | None = None,
    now: datetime | None = None,
) -> int:
    """Delete expired presence lease rows and return the number removed."""
    cutoff = now or datetime.now(UTC)
    stmt = delete(EpisodePresence).where(EpisodePresence.expires_at <= cutoff)
    if dataset_id is not None:
        stmt = stmt.where(EpisodePresence.dataset_id == dataset_id)
    if episode_ids:
        stmt = stmt.where(EpisodePresence.episode_id.in_(list(episode_ids)))
    result = db.execute(stmt)
    return int(result.rowcount or 0)


def load_episode_indices(
    db: Session,
    dataset_ids: Sequence[str],
    episode_ids: Sequence[uuid.UUID],
) -> dict[uuid.UUID, int]:
    """Resolve 0-based ordinal indices for active curated episodes using window functions."""
    unique_ds = sorted({ds for ds in dataset_ids if ds})
    unique_eps = list({ep for ep in episode_ids if ep is not None})
    if not unique_ds or not unique_eps:
        return {}

    ranked = (
        select(
            CuratedEpisode.id.label("id"),
            (
                func.row_number().over(
                    partition_by=CuratedEpisode.dataset_id,
                    order_by=CuratedEpisode.sort_key.asc(),
                )
                - 1
            ).label("ordinal_index"),
        )
        .where(CuratedEpisode.dataset_id.in_(unique_ds))
        .subquery()
    )
    rows = db.execute(
        select(ranked.c.id, ranked.c.ordinal_index).where(ranked.c.id.in_(unique_eps))
    ).all()
    return {ep_id: int(idx) for ep_id, idx in rows}


def to_participant(
    row: EpisodePresence,
    user: User,
    episode_index_map: dict[uuid.UUID, int],
) -> PresenceParticipant:
    """Serialize an ``EpisodePresence`` + ``User`` pair into ``PresenceParticipant``."""
    mode_val: PresenceMode = (
        PRESENCE_MODE_EDITING if row.mode == PRESENCE_MODE_EDITING else PRESENCE_MODE_VIEWING
    )
    ep_id_str = str(row.episode_id) if row.episode_id is not None else None
    ep_idx = episode_index_map.get(row.episode_id) if row.episode_id is not None else None
    return PresenceParticipant(
        actor_id=row.actor_id,
        user_id=str(user.id),
        username=user.username,
        display_name=user.display_name,
        avatar_url=build_avatar_url(user.id, user.avatar_version),
        dataset_id=row.dataset_id,
        episode_id=ep_id_str,
        episode_index=ep_idx,
        can_edit=bool(row.can_edit),
        mode=mode_val,
        has_lock=False,
        acquired_at=as_utc_iso(row.acquired_at),
        last_heartbeat_at=as_utc_iso(row.last_heartbeat_at),
        expires_at=as_utc_iso(row.expires_at),
    )


def participant_sort_key(p: PresenceParticipant) -> tuple[int, int, str, str]:
    """Order presence participants: active editors first, then viewers, then episode index."""
    return (
        0 if p.mode == PRESENCE_MODE_EDITING else 1,
        p.episode_index if p.episode_index is not None else 10**9,
        p.display_name.lower(),
        p.actor_id,
    )
