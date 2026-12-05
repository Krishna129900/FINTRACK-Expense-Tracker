import json
import uuid
from datetime import datetime, timezone
from app.extensions import db


class ChatSession(db.Model):
    __tablename__ = "chat_sessions"

    id = db.Column(
        db.String(64), primary_key=True, default=lambda: uuid.uuid4().hex
    )
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title = db.Column(db.String(120), nullable=False, default="New Conversation")
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    user = db.relationship("User", back_populates="chat_sessions")
    messages = db.relationship(
        "ChatMessage",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="ChatMessage.created_at.asc(), ChatMessage.id.asc()",
    )
    pending_actions = db.relationship(
        "PendingAction",
        back_populates="session",
        cascade="all, delete-orphan",
    )

    def to_dict(self, include_preview: bool = False) -> dict:
        data = {
            "id": self.id,
            "title": self.title,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "message_count": len(self.messages),
        }
        if include_preview:
            last_msg = self.messages[-1] if self.messages else None
            data["preview"] = (
                last_msg.content[:90] + ("..." if len(last_msg.content) > 90 else "")
                if last_msg
                else ""
            )
        return data


class ChatMessage(db.Model):
    __tablename__ = "chat_messages"

    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(
        db.String(64),
        db.ForeignKey("chat_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role = db.Column(db.String(20), nullable=False)
    content = db.Column(db.Text, nullable=False)
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    __table_args__ = (
        db.CheckConstraint(
            "role IN ('user', 'assistant')",
            name="ck_chat_messages_role",
        ),
    )

    session = db.relationship("ChatSession", back_populates="messages")

    def to_dict(self, pending_action=None) -> dict:
        data = {
            "id": self.id,
            "session_id": self.session_id,
            "role": self.role,
            "content": self.content,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
        if pending_action is not None:
            data["pending_action"] = pending_action.to_dict()
        return data


class PendingAction(db.Model):
    __tablename__ = "fin_g_pending_actions"

    id = db.Column(
        db.String(64), primary_key=True, default=lambda: uuid.uuid4().hex
    )
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    session_id = db.Column(
        db.String(64),
        db.ForeignKey("chat_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    message_id = db.Column(
        db.Integer,
        db.ForeignKey("chat_messages.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    action_name = db.Column(db.String(50), nullable=False)
    arguments_json = db.Column(db.Text, nullable=False)
    preview_json = db.Column(db.Text, nullable=False)
    status = db.Column(db.String(20), nullable=False, default="pending", index=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    resolved_at = db.Column(db.DateTime(timezone=True), nullable=True)

    __table_args__ = (
        db.CheckConstraint(
            "status IN ('pending', 'confirmed', 'cancelled')",
            name="ck_pending_actions_status",
        ),
    )

    session = db.relationship("ChatSession", back_populates="pending_actions")

    def get_arguments(self) -> dict:
        try:
            return json.loads(self.arguments_json)
        except ValueError:
            return {}

    def get_preview(self) -> dict:
        try:
            return json.loads(self.preview_json)
        except ValueError:
            return {}

    def to_dict(self) -> dict:
        preview = self.get_preview()
        return {
            "action_id": self.id,
            "action_name": self.action_name,
            "status": self.status,
            "preview": preview,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "resolved_at": self.resolved_at.isoformat() if self.resolved_at else None,
        }
