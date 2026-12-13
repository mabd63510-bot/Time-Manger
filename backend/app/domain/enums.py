from enum import StrEnum


class TaskKind(StrEnum):
    TASK = "task"
    ASSIGNMENT = "assignment"


class Priority(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    URGENT = "urgent"


class TaskStatus(StrEnum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    MISSED = "missed"
    CANCELED = "canceled"


class SessionStatus(StrEnum):
    PLANNED = "planned"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    MISSED = "missed"
    CANCELED = "canceled"


class Actor(StrEnum):
    USER = "user"
    ASTA = "asta"
    SYSTEM = "system"
    ADAPTER = "adapter"


class Locale(StrEnum):
    EN = "en"
    HE = "he"
    AR = "ar"


class WeekStart(StrEnum):
    SUNDAY = "sunday"
    MONDAY = "monday"
    SATURDAY = "saturday"


class ReminderTarget(StrEnum):
    TASK = "task"
    WORK_SESSION = "work_session"
    EVENT = "event"
    DEADLINE = "deadline"
    LINKED_EVENT = "linked_event"  # a task, anchored on its linked event's start


class ReminderStatus(StrEnum):
    ACTIVE = "active"
    SNOOZED = "snoozed"
    DISMISSED = "dismissed"


class TimeOfDay(StrEnum):
    ANY = "any"
    MORNING = "morning"
    AFTERNOON = "afternoon"
    EVENING = "evening"


# Semantic color tokens a category may use (never a hex value). The design system maps each name
# to a theme-aware color; a category chip always carries its name as text as well.
CATEGORY_COLOR_TOKENS = tuple(f"category-{i}" for i in range(1, 9))
