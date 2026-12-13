"""Categories: a name, a semantic color token and an optional icon, assignable to tasks/events."""

import re
import unicodedata
from collections import Counter
from typing import Any

from sqlalchemy import func, select, update

from app.db.models import CalendarEvent, Category, Task
from app.domain.enums import CATEGORY_COLOR_TOKENS
from app.errors import Conflict, NotFound, ValidationFailed
from app.services.base import BaseService, snapshot


def clean_name(name: str) -> str:
    """One stored form for a name, so names that look the same are the same (NFC)."""
    return unicodedata.normalize("NFC", name.strip())


def name_key(name: str) -> str:
    """Compare names ignoring case in every script (SQLite's lower() only folds A-Z)."""
    return clean_name(name).casefold()


# A sensible first icon for a category from words in its name (English, Hebrew, Arabic), so color
# is never the only clue. The user can change it in Settings. Keep in step with migration 0012.
ICON_GUESSES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("briefcase", ("work", "job", "office", "business", "meeting", "עבודה", "משרד", "عمل", "شغل")),
    ("graduation-cap", ("university", "college", "degree", "אוניברסיטה", "תואר", "جامعة")),
    ("book", ("study", "studies", "school", "course", "lecture", "class", "homework", "exam",
              "learn", "לימוד", "שיעור", "קורס", "מבחן", "دراسة", "مدرسة", "درس")),
    ("dumbbell", ("gym", "sport", "workout", "fitness", "training", "run", "כושר", "ספורט",
                  "אימון", "رياضة", "تمرين")),
    ("code", ("code", "coding", "dev", "development", "programming", "automation", "software",
              "תכנות", "פיתוח", "برمجة")),
    ("users", ("family", "friends", "kids", "משפחה", "חברים", "ילדים", "عائلة", "أصدقاء")),
    ("house", ("home", "house", "chores", "בית", "منزل", "بيت")),
    ("heart", ("personal", "me", "self", "אישי", "شخصي")),
    ("shopping-cart", ("shop", "shopping", "groceries", "קניות", "تسوق")),
    ("plane", ("travel", "trip", "vacation", "holiday", "טיול", "חופשה", "سفر")),
    ("stethoscope", ("health", "doctor", "medical", "בריאות", "רופא", "صحة", "طبيب")),
    ("wallet", ("money", "finance", "bills", "budget", "כסף", "כספים", "مال", "فواتير")),
    ("music", ("music", "guitar", "piano", "מוזיקה", "موسيقى")),
)  # fmt: skip
DEFAULT_ICON = "tag"


def guess_icon(name: str) -> str:
    words = re.findall(r"\w+", name_key(name))
    for icon, keys in ICON_GUESSES:
        for key in keys:
            if key.isascii():
                if any(w == key or (len(key) >= 4 and w.startswith(key)) for w in words):
                    return icon
            elif key in name_key(name):  # Hebrew/Arabic words often carry a prefix letter
                return icon
    return DEFAULT_ICON


class CategoryService(BaseService):
    def get(self, category_id: str) -> Category:
        cat = self.get_scoped(Category, category_id)
        if cat is None:
            raise NotFound("Category not found")
        return cat

    def list_all(self) -> list[Category]:
        q = select(Category).where(Category.workspace_id == self.ctx.workspace_id)
        order = (Category.position, func.lower(Category.name), Category.id)
        return list(self.s.scalars(q.order_by(*order)))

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
        last = self.s.scalar(
            select(func.max(Category.position)).where(
                Category.workspace_id == self.ctx.workspace_id
            )
        )
        cat = self.add(
            Category,
            name=name,
            color_token=token,
            icon=data.get("icon") or guess_icon(name),
            position=(last or 0) + 1,
        )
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

    def reorder(self, ids: list[str]) -> list[Category]:
        """Put the categories in the given order; any not listed keep their order after them."""
        cats = self.list_all()
        by_id = {c.id: c for c in cats}
        unknown = [i for i in ids if i not in by_id]
        if unknown:
            raise NotFound("Category not found")
        seen = set(ids)
        ordered = [by_id[i] for i in dict.fromkeys(ids)] + [c for c in cats if c.id not in seen]
        for pos, cat in enumerate(ordered, start=1):
            if cat.position != pos:
                before = snapshot(cat)
                cat.position = pos
                cat.updated_at = self.ctx.now
                self.s.flush()
                self.record("update", "category", cat.id, before, snapshot(cat))
        self.s.commit()
        return ordered

    def delete(self, category_id: str, move_to: str | None = None) -> None:
        """Delete a category. Its tasks and events move to ``move_to`` or become uncategorized."""
        cat = self.get(category_id)
        target = self.get(move_to) if move_to else None
        if target is not None and target.id == cat.id:
            raise ValidationFailed("Move the items to another category.")
        before = snapshot(cat)
        before["moved_to"] = target.id if target else None
        for model, key in ((Task, "tasks"), (CalendarEvent, "events")):
            n = self.s.scalar(
                select(func.count()).select_from(model).where(model.category_id == cat.id)
            )
            before[f"{'moved' if target else 'unassigned'}_{key}"] = n or 0
            self.s.execute(
                update(model)
                .where(model.category_id == cat.id)
                .values(
                    category_id=target.id if target else None,
                    category=target.name if target else None,
                )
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
