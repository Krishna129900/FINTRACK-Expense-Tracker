from app.extensions import db
from app.models.notification import Notification


def create_notification(
    user_id: int,
    title: str,
    message: str,
    notification_type: str = "info",
    commit: bool = False,
) -> Notification:
    notification = Notification(
        user_id=user_id,
        title=title[:150],
        message=message[:500],
        notification_type=notification_type,
        is_read=False,
    )
    db.session.add(notification)
    if commit:
        db.session.commit()
    return notification
