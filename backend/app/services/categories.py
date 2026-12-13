"""Categories: a name, a semantic color token and an optional icon, assignable to tasks/events."""

import unicodedata
from collections import Counter
from typing import Any

from sqlalchemy import func, select, update

from app.db.models import CalendarEvent, Category, Task
from app.domain.enums import CATEGORY_COLOR_TOKENS
from app.errors import Conflict, NotFound
from app.services.base import BaseService, snapshot


def clean_name(name: str) -> str:
    """One stored form for a name, so names that look the same are the same (NFC)."""
    return unicodedata.normalize("NFC", name.strip())


def name_key(name: str) -> str:
    """Compare names ignoring case in every script (SQLite's lower() only folds A-Z)."""
    return clean_name(name).casefold()


class CategoryService(BaseService):
    def get(self, category_id: str) -> Category:
        cat = self.get_scoped(Category, category_id)
        if cat is None:
            raise NotFound("Category not found")
        return cat

    def list_all(self) -> list[Category]:
        q = select(Category).where(Category.workspace_id == self.ctx.workspace_id)
        return list(self.s.scalars(q.order_by(func.lower(Category.name), Category.id)))

    def by_name(self, name: str) -> Category | None:
        key = name_key(name)
        return next((c for c in self.list_all() if name_key(c.name) == key), None)

    def _ensure_unique(self, name: str, exclude_id: str | None = None) -> None:
        other = self.by_name(name)
        if other is not None and other.id != exclude_id:
            raise Conflict("A category with this name already exists.", code="category_exists")

    def next_color(self) -> str:
        """The least used color, first in order: a color freed by a delete is reused first."""
        used = Counter(c.color_token for c in self.list_all())
        return min(CATEGORY_COLOR_TOKENS, key=lambda tok: used[tok])

    def create(self, data: dict[str, Any]) -> Category:
        name = clean_name(data["name"])
        self._ensure_unique(name)
        token = data.get("color_token") or self.next_color()
        cat = self.add(Category, name=name, color_token=token, icon=data.get("icon"))
        self.s.flush()
        self.record("create", "category", cat.id, None, snapshot(cat))
        self.s.commit()
        return cat

    def update(self, category_id: str, changes: dict[str, Any]) -> Category:
        cat = self.get(category_id)
        before = snapshot(cat)
        if "name" in changes:
            changes = {**changes, "name": clean_name(changes["name"])}
            self._ensure_unique(changes["name"], cat.id)
        for key in ("name", "color_token", "icon"):
            if key in changes:
                setattr(cat, key, changes[key])
        cat.updated_at = self.ctx.now
        if "name" in changes:  # keep the denormalized legacy text in step
            for model in (Task, CalendarEvent):
                self.s.execute(
                    update(model).where(model.category_id == cat.id).values(category=cat.name)
                )
        self.s.flush()
        self.record("update", "category", cat.id, before, snapshot(cat))
        self.s.commit()
        return cat

    def delete(self, category_id: str) -> None:
        cat = self.get(category_id)
        before = snapshot(cat)
        for model, key in ((Task, "tasks"), (CalendarEvent, "events")):
            n = self.s.scalar(
                select(func.count()).select_from(model).where(model.category_id == cat.id)
            )
            before[f"unassigned_{key}"] = n or 0
            self.s.execute(
                update(model)
                .where(model.category_id == cat.id)
                .values(category_id=None, category=None)
            )
        self.record("delete", "category", cat.id, before, None)
        self.s.delete(cat)
        self.s.commit()

    def link(self, data: dict[str, Any]) -> None:
        """Make ``category_id`` and the legacy ``category`` name agree (in place).

        An explicit ``category_id`` wins; a bare name is matched to an existing category
        (case-insensitive) and otherwise stays a plain label; null clears both.
        """
        cid = data.get("category_id")
        if cid is not None:
            data["category"] = self.get(cid).name
        elif data.get("category"):
            cat = self.by_name(data["category"])
            data["category_id"] = cat.id if cat else None
            if cat:
                data["category"] = cat.name
        elif "category_id" in data or "category" in data:
            data["category_id"] = None
            data["category"] = None
