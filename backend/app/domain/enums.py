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
