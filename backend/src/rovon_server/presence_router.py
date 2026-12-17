"""HTTP API routes for real-time dataset soft presence."""

from __future__ import annotations

from fastapi import APIRouter, Body, Depends, Query
from sqlalchemy.orm import Session

from .auth import require_authenticated_user
from .authorization import (
    AuthorizedDatasetContext,
    AuthorizedTeamContext,
    build_scoped_actor_id,
    require_dataset_permission,
    require_team_permission,
)
from .database import get_db
from .models import (
    DatasetPresenceResponse,
    PresenceUpdateResponse,
    PresenceUpsertRequest,
    TeamPresenceResponse,
)
from .presence import (
    leave_dataset_presence,
    list_dataset_presence,
    list_team_presence,
    upsert_dataset_presence,
)
from .routers import get_actor_id

presence_router = APIRouter(
    prefix="/api",
    tags=["presence"],
    dependencies=[Depends(require_authenticated_user)],
)


@presence_router.get(
    "/datasets/{dataset_id}/presence",
    response_model=DatasetPresenceResponse,
)
def get_dataset_presence(
    dataset_id: str,
    auth_ctx: AuthorizedDatasetContext = Depends(require_dataset_permission("can_view")),
    db: Session = Depends(get_db),
) -> DatasetPresenceResponse:
    """List active collaborators and lock statuses inside ``dataset_id``."""
    return list_dataset_presence(db, dataset_id=dataset_id, team=auth_ctx.team)


@presence_router.put(
    "/datasets/{dataset_id}/presence",
    response_model=PresenceUpdateResponse,
)
def put_dataset_presence(
    dataset_id: str,
    payload: PresenceUpsertRequest,
    auth_ctx: AuthorizedDatasetContext = Depends(require_dataset_permission("can_view")),
    actor_id: str = Depends(get_actor_id),
    db: Session = Depends(get_db),
) -> PresenceUpdateResponse:
    """Heartbeat or switch active soft-presence episode."""
    res = upsert_dataset_presence(
        db,
        dataset_id=dataset_id,
        team=auth_ctx.team,
        user=auth_ctx.user,
        actor_id=actor_id,
        can_edit=bool(auth_ctx.permissions.can_edit),
        episode_id=payload.episode_id,
    )
    db.commit()
    return res


@presence_router.delete(
    "/datasets/{dataset_id}/presence",
    response_model=dict[str, bool],
)
def delete_dataset_presence(
    dataset_id: str,
    _auth: AuthorizedDatasetContext = Depends(require_dataset_permission("can_view")),
    actor_id: str = Depends(get_actor_id),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Explicitly leave presence and release any active lock for this browser tab."""
    removed = leave_dataset_presence(db, dataset_id=dataset_id, actor_id=actor_id)
    db.commit()
    return {"ok": True, "removed": removed}


@presence_router.post(
    "/datasets/{dataset_id}/presence/leave",
    response_model=dict[str, bool],
)
def post_leave_dataset_presence(
    dataset_id: str,
    actor_id_query: str | None = Query(default=None, alias="actor_id"),
    payload: dict[str, str] | None = Body(default=None),
    auth_ctx: AuthorizedDatasetContext = Depends(require_dataset_permission("can_view")),
    header_actor_id: str = Depends(get_actor_id),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Beacon-friendly POST endpoint to clean up tab presence on page unload."""
    raw_actor = None
    if isinstance(payload, dict) and isinstance(payload.get("actor_id"), str):
        raw_actor = payload["actor_id"]
    elif actor_id_query:
        raw_actor = actor_id_query
    scoped_actor = (
        build_scoped_actor_id(auth_ctx.user.id, raw_actor) if raw_actor else header_actor_id
    )
    removed = leave_dataset_presence(db, dataset_id=dataset_id, actor_id=scoped_actor)
    db.commit()
    return {"ok": True, "removed": removed}


@presence_router.get(
    "/teams/{team_id}/presence",
    response_model=TeamPresenceResponse,
)
def get_team_presence(
    auth_ctx: AuthorizedTeamContext = Depends(require_team_permission("can_view")),
    db: Session = Depends(get_db),
) -> TeamPresenceResponse:
    """List active collaborators across all datasets belonging to ``team_id``."""
    return list_team_presence(db, team_id=auth_ctx.team.id)
