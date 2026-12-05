from flask import Blueprint, g, jsonify
from app.extensions import db
from app.models.notification import Notification
from app.services.auth_service import login_required

notifications_bp = Blueprint(
    "notifications", __name__, url_prefix="/api/notifications"
)


@notifications_bp.route("", methods=["GET"])
@login_required
def list_notifications():
    user_id = g.current_user.id
    notifications = (
        Notification.query.filter_by(user_id=user_id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(50)
        .all()
    )
    unread_count = Notification.query.filter_by(
        user_id=user_id, is_read=False
    ).count()

    return (
        jsonify(
            {
                "notifications": [n.to_dict() for n in notifications],
                "unread_count": unread_count,
            }
        ),
        200,
    )


@notifications_bp.route("/<int:notif_id>/read", methods=["PUT"])
@login_required
def mark_as_read(notif_id: int):
    user_id = g.current_user.id
    notif = Notification.query.filter_by(id=notif_id, user_id=user_id).first()
    if notif is None:
        return jsonify({"error": "Notification not found."}), 404

    notif.is_read = True
    db.session.commit()

    unread_count = Notification.query.filter_by(
        user_id=user_id, is_read=False
    ).count()
    return (
        jsonify(
            {
                "message": "Notification marked as read.",
                "notification": notif.to_dict(),
                "unread_count": unread_count,
            }
        ),
        200,
    )


@notifications_bp.route("/read-all", methods=["PUT"])
@login_required
def mark_all_as_read():
    user_id = g.current_user.id
    Notification.query.filter_by(user_id=user_id, is_read=False).update(
        {"is_read": True}
    )
    db.session.commit()

    return jsonify({"message": "All notifications marked as read.", "unread_count": 0}), 200
