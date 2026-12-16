from app.models.bookmark import Bookmark
from app.models.curriculum import Book, Chapter, Grade, Page, Subject, Topic
from app.models.reading_progress import ReadingProgress
from app.models.refresh_token import RefreshToken
from app.models.task import Task
from app.models.user import User

__all__ = [
    "Bookmark",
    "Book",
    "Chapter",
    "Grade",
    "Page",
    "ReadingProgress",
    "RefreshToken",
    "Subject",
    "Task",
    "Topic",
    "User",
]

from app.models.ai_tutor import AIModelConfig, Avatar, AvatarMessage, AvatarSession

__all__ += ["AIModelConfig", "Avatar", "AvatarMessage", "AvatarSession"]
