from typing import Annotated, Literal

from fastapi import APIRouter, Query, Response

from app.api.deps import ConfirmDep, CtxDep
from app.api.schemas import (
    TaskCreate,
    TaskHistoryOut,
    TaskList,
    TaskOut,
    TaskUpdate,
    TransitionIn,
    TransitionOut,
    UtcDt,
)
from app.db.models import Task
from app.domain.enums import Priority, TaskStatus
from app.services.links import LinkService
from app.services.tasks import TaskService

router = APIRouter(prefix="/tasks", tags=["tasks"])


def _outs(ctx: CtxDep, tasks: list[Task]) -> list[TaskOut]:
    """TaskOut with the linked event's summary filled in."""
    LinkService(ctx).annotate(tasks)
    return [TaskOut.model_validate(t) for t in tasks]


def _out(ctx: CtxDep, task: Task) -> TaskOut:
    return _outs(ctx, [task])[0]


@router.get("", response_model=TaskList)
def list_tasks(
    ctx: CtxDep,
    status: TaskStatus | None = None,
    priority: Priority | None = None,
    category: Annotated[str | None, Query(max_length=64)] = None,
    category_id: Annotated[str | None, Query(max_length=36)] = None,
    parent_id: Annotated[str | None, Query(max_length=36)] = None,
    event_id: Annotated[str | None, Query(max_length=36)] = None,
    due_start: UtcDt | None = None,
    due_end: UtcDt | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> TaskList:
    rows, total = TaskService(ctx).list_tasks(
        status=status, priority=priority, category=category, category_id=category_id,
        parent_id=parent_id, event_id=event_id,
        due_start=due_start, due_end=due_end, limit=limit, offset=offset,
    )  # fmt: skip
    return TaskList(items=_outs(ctx, rows), total=total)


@router.post("", response_model=TaskOut, status_code=201)
def create_task(body: TaskCreate, ctx: CtxDep) -> TaskOut:
    return _out(ctx, TaskService(ctx).create(body.model_dump()))


@router.get("/{task_id}", response_model=TaskOut)
def get_task(task_id: str, ctx: CtxDep) -> TaskOut:
    return _out(ctx, TaskService(ctx).get_fresh(task_id))


@router.patch("/{task_id}", response_model=TaskOut)
def update_task(task_id: str, body: TaskUpdate, ctx: CtxDep) -> TaskOut:
    changes = body.model_dump(exclude_unset=True)
    return _out(ctx, TaskService(ctx).update(task_id, changes))


@router.delete("/{task_id}", status_code=204, dependencies=[ConfirmDep])
def delete_task(
    task_id: str, ctx: CtxDep, subtasks: Literal["delete", "detach"] | None = None
) -> Response:
    TaskService(ctx).delete(task_id, subtasks)
    return Response(status_code=204)


@router.post("/{task_id}/transition", response_model=TransitionOut)
def transition_task(task_id: str, body: TransitionIn, ctx: CtxDep) -> TransitionOut:
    task, nxt = TaskService(ctx).transition(task_id, body.to)
    return TransitionOut(
        task=_out(ctx, task),
        next_task=_out(ctx, nxt) if nxt else None,
    )


@router.get("/{task_id}/history", response_model=list[TaskHistoryOut])
def task_history(task_id: str, ctx: CtxDep) -> list[TaskHistoryOut]:
    return [TaskHistoryOut.model_validate(h) for h in TaskService(ctx).history(task_id)]


@router.get("/{task_id}/subtasks", response_model=TaskList)
def list_subtasks(task_id: str, ctx: CtxDep) -> TaskList:
    svc = TaskService(ctx)
    svc.get(task_id)
    rows, total = svc.list_tasks(parent_id=task_id, limit=500)
    return TaskList(items=_outs(ctx, rows), total=total)


@router.post("/{task_id}/subtasks", response_model=TaskOut, status_code=201)
def create_subtask(task_id: str, body: TaskCreate, ctx: CtxDep) -> TaskOut:
    data = body.model_dump()
    data["parent_task_id"] = task_id
    return _out(ctx, TaskService(ctx).create(data))
