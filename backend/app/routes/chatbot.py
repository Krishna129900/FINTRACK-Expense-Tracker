from datetime import datetime, timezone
from flask import Blueprint, g, jsonify, request
from app.extensions import db
from app.models.chat import ChatMessage, ChatSession, PendingAction
from app.services.auth_service import login_required
from app.services.chatbot_service import (
    ChatbotError,
    check_rate_limit,
    detect_pending_decision,
    generate_fing_turn,
    sanitize_chat_message,
)
from app.services.fin_g_actions import execute_confirmed_action

chatbot_bp = Blueprint("chatbot", __name__, url_prefix="/api/fin-g")

MAX_CHAT_REQUEST_BYTES = 32 * 1024


def _derive_session_title(message: str) -> str:
    clean = " ".join(message.split())
    if len(clean) <= 48:
        return clean
    return clean[:45].rstrip() + "..."


def _cancel_older_pending(user_id: int, session_id: str) -> None:
    older = PendingAction.query.filter_by(
        user_id=user_id, session_id=session_id, status="pending"
    ).all()
    now = datetime.now(timezone.utc)
    for item in older:
        item.status = "cancelled"
        item.resolved_at = now


@chatbot_bp.route("/chat", methods=["POST"])
@login_required
def chat():
    if request.content_length and request.content_length > MAX_CHAT_REQUEST_BYTES:
        return jsonify({"error": "Request payload is too large."}), 413

    user = g.current_user
    allowed, retry_after = check_rate_limit(user.id)
    if not allowed:
        response = jsonify(
            {
                "success": False,
                "error": f"You are sending messages too quickly. Please wait {retry_after} seconds and try again.",
                "retryable": True,
            }
        )
        response.status_code = 429
        response.headers["Retry-After"] = str(retry_after)
        return response

    data = request.get_json(silent=True) or {}
    regenerate = bool(data.get("regenerate", False))
    conversation_id = (data.get("conversation_id") or "").strip() or None

    session_obj = None
    if conversation_id:
        session_obj = ChatSession.query.filter_by(
            id=conversation_id, user_id=user.id
        ).first()
        if session_obj is None:
            return jsonify({"error": "Conversation session not found."}), 404

    if regenerate:
        if session_obj is None or not session_obj.messages:
            return jsonify({"error": "Nothing to regenerate in this conversation."}), 400

        messages_list = list(session_obj.messages)
        if messages_list[-1].role == "assistant":
            last_assistant = messages_list.pop()
            db.session.delete(last_assistant)
            db.session.flush()

        if not messages_list or messages_list[-1].role != "user":
            db.session.rollback()
            return jsonify({"error": "No user message found to regenerate."}), 400

        _cancel_older_pending(user.id, session_obj.id)
        target_user_msg = messages_list[-1]
        prior_history = [
            {"role": m.role, "content": m.content} for m in messages_list[:-1]
        ]

        try:
            turn_result = generate_fing_turn(
                user=user,
                session_id=session_obj.id,
                conversation_history=prior_history,
                latest_user_message=target_user_msg.content,
            )
        except ChatbotError as err:
            db.session.rollback()
            return (
                jsonify(
                    {
                        "success": False,
                        "error": err.message,
                        "retryable": err.retryable,
                    }
                ),
                err.status_code,
            )

        assistant_msg = ChatMessage(
            session_id=session_obj.id,
            user_id=user.id,
            role="assistant",
            content=turn_result["reply"],
        )
        session_obj.updated_at = datetime.now(timezone.utc)
        db.session.add(assistant_msg)
        db.session.flush()

        pending = turn_result.get("pending_action")
        if pending is not None:
            pending.message_id = assistant_msg.id
            db.session.add(pending)

        db.session.commit()

        return (
            jsonify(
                {
                    "success": True,
                    "assistant": "FIN-G",
                    "reply": turn_result["reply"],
                    "conversation_id": session_obj.id,
                    "session_title": session_obj.title,
                    "message": assistant_msg.to_dict(pending_action=pending),
                    "pending_action": pending.to_dict() if pending else None,
                    "ui_actions": turn_result.get("ui_actions", []),
                    "refresh_dashboard": any(
                        a.get("type") == "refresh_dashboard"
                        for a in turn_result.get("ui_actions", [])
                    ),
                }
            ),
            200,
        )

    ok_msg, msg_or_err = sanitize_chat_message(data.get("message"))
    if not ok_msg:
        return jsonify({"success": False, "error": msg_or_err}), 400

    # Check if user replied with an explicit confirmation/cancellation to an active pending action
    if session_obj is not None:
        active_pending = (
            PendingAction.query.filter_by(
                user_id=user.id, session_id=session_obj.id, status="pending"
            )
            .order_by(PendingAction.created_at.desc())
            .first()
        )
        if active_pending is not None:
            decision = detect_pending_decision(msg_or_err)
            if decision == "confirm":
                user_msg = ChatMessage(
                    session_id=session_obj.id,
                    user_id=user.id,
                    role="user",
                    content=msg_or_err,
                )
                db.session.add(user_msg)
                exec_res, exec_err = execute_confirmed_action(active_pending, user)
                if exec_err:
                    db.session.rollback()
                    return jsonify({"success": False, "error": exec_err}), 400

                assistant_msg = ChatMessage(
                    session_id=session_obj.id,
                    user_id=user.id,
                    role="assistant",
                    content=exec_res["reply"],
                )
                session_obj.updated_at = datetime.now(timezone.utc)
                db.session.add(assistant_msg)
                db.session.commit()

                return (
                    jsonify(
                        {
                            "success": True,
                            "assistant": "FIN-G",
                            "reply": exec_res["reply"],
                            "conversation_id": session_obj.id,
                            "session_title": session_obj.title,
                            "user_message": user_msg.to_dict(),
                            "message": assistant_msg.to_dict(),
                            "resolved_action": active_pending.to_dict(),
                            "alerts": exec_res.get("alerts", []),
                            "refresh_dashboard": True,
                            "ui_actions": [],
                        }
                    ),
                    200,
                )

            if decision == "cancel":
                active_pending.status = "cancelled"
                active_pending.resolved_at = datetime.now(timezone.utc)
                user_msg = ChatMessage(
                    session_id=session_obj.id,
                    user_id=user.id,
                    role="user",
                    content=msg_or_err,
                )
                reply_text = "Action cancelled. No changes were made to your FINTRACK records."
                assistant_msg = ChatMessage(
                    session_id=session_obj.id,
                    user_id=user.id,
                    role="assistant",
                    content=reply_text,
                )
                session_obj.updated_at = datetime.now(timezone.utc)
                db.session.add(user_msg)
                db.session.add(assistant_msg)
                db.session.commit()

                return (
                    jsonify(
                        {
                            "success": True,
                            "assistant": "FIN-G",
                            "reply": reply_text,
                            "conversation_id": session_obj.id,
                            "session_title": session_obj.title,
                            "user_message": user_msg.to_dict(),
                            "message": assistant_msg.to_dict(),
                            "resolved_action": active_pending.to_dict(),
                            "refresh_dashboard": False,
                            "ui_actions": [],
                        }
                    ),
                    200,
                )

    created_new_session = False
    if session_obj is None:
        session_obj = ChatSession(
            user_id=user.id,
            title=_derive_session_title(msg_or_err),
        )
        db.session.add(session_obj)
        db.session.flush()
        created_new_session = True
    else:
        _cancel_older_pending(user.id, session_obj.id)

    prior_history = [
        {"role": m.role, "content": m.content} for m in session_obj.messages
    ]

    try:
        turn_result = generate_fing_turn(
            user=user,
            session_id=session_obj.id,
            conversation_history=prior_history,
            latest_user_message=msg_or_err,
        )
    except ChatbotError as err:
        if created_new_session:
            db.session.rollback()
        return (
            jsonify(
                {
                    "success": False,
                    "error": err.message,
                    "retryable": err.retryable,
                }
            ),
            err.status_code,
        )

    session_obj.updated_at = datetime.now(timezone.utc)
    user_msg = ChatMessage(
        session_id=session_obj.id,
        user_id=user.id,
        role="user",
        content=msg_or_err,
    )
    assistant_msg = ChatMessage(
        session_id=session_obj.id,
        user_id=user.id,
        role="assistant",
        content=turn_result["reply"],
    )
    db.session.add(user_msg)
    db.session.add(assistant_msg)
    db.session.flush()

    pending = turn_result.get("pending_action")
    if pending is not None:
        pending.message_id = assistant_msg.id
        db.session.add(pending)

    db.session.commit()

    return (
        jsonify(
            {
                "success": True,
                "assistant": "FIN-G",
                "reply": turn_result["reply"],
                "conversation_id": session_obj.id,
                "session_title": session_obj.title,
                "user_message": user_msg.to_dict(),
                "message": assistant_msg.to_dict(pending_action=pending),
                "pending_action": pending.to_dict() if pending else None,
                "ui_actions": turn_result.get("ui_actions", []),
                "refresh_dashboard": any(
                    a.get("type") == "refresh_dashboard"
                    for a in turn_result.get("ui_actions", [])
                ),
            }
        ),
        200,
    )


@chatbot_bp.route("/actions/<action_id>/confirm", methods=["POST"])
@login_required
def confirm_action(action_id: str):
    user = g.current_user
    pending = PendingAction.query.filter_by(id=action_id, user_id=user.id).first()
    if pending is None:
        return jsonify({"error": "Pending action not found."}), 404

    if pending.status != "pending":
        return jsonify({"error": f"This action was already {pending.status}."}), 409

    result, err = execute_confirmed_action(pending, user)
    if err:
        db.session.rollback()
        return jsonify({"error": err}), 400

    session_obj = ChatSession.query.filter_by(
        id=pending.session_id, user_id=user.id
    ).first()
    assistant_msg = None
    if session_obj is not None:
        assistant_msg = ChatMessage(
            session_id=session_obj.id,
            user_id=user.id,
            role="assistant",
            content=result["reply"],
        )
        session_obj.updated_at = datetime.now(timezone.utc)
        db.session.add(assistant_msg)
        db.session.commit()

    return (
        jsonify(
            {
                "success": True,
                "assistant": "FIN-G",
                "reply": result["reply"],
                "action": pending.to_dict(),
                "message": assistant_msg.to_dict() if assistant_msg else None,
                "alerts": result.get("alerts", []),
                "refresh_dashboard": True,
            }
        ),
        200,
    )


@chatbot_bp.route("/actions/<action_id>/cancel", methods=["POST"])
@login_required
def cancel_action(action_id: str):
    user = g.current_user
    pending = PendingAction.query.filter_by(id=action_id, user_id=user.id).first()
    if pending is None:
        return jsonify({"error": "Pending action not found."}), 404

    if pending.status != "pending":
        return jsonify({"error": f"This action was already {pending.status}."}), 409

    pending.status = "cancelled"
    pending.resolved_at = datetime.now(timezone.utc)

    reply_text = "Action cancelled. No changes were made to your FINTRACK records."
    session_obj = ChatSession.query.filter_by(
        id=pending.session_id, user_id=user.id
    ).first()
    assistant_msg = None
    if session_obj is not None:
        assistant_msg = ChatMessage(
            session_id=session_obj.id,
            user_id=user.id,
            role="assistant",
            content=reply_text,
        )
        session_obj.updated_at = datetime.now(timezone.utc)
        db.session.add(assistant_msg)

    db.session.commit()

    return (
        jsonify(
            {
                "success": True,
                "assistant": "FIN-G",
                "reply": reply_text,
                "action": pending.to_dict(),
                "message": assistant_msg.to_dict() if assistant_msg else None,
                "refresh_dashboard": False,
            }
        ),
        200,
    )


@chatbot_bp.route("/sessions", methods=["GET"])
@login_required
def list_sessions():
    sessions = (
        ChatSession.query.filter_by(user_id=g.current_user.id)
        .order_by(ChatSession.updated_at.desc())
        .limit(20)
        .all()
    )
    return (
        jsonify(
            {
                "sessions": [s.to_dict(include_preview=True) for s in sessions],
            }
        ),
        200,
    )


@chatbot_bp.route("/sessions/<session_id>", methods=["GET"])
@login_required
def get_session(session_id: str):
    session_obj = ChatSession.query.filter_by(
        id=session_id, user_id=g.current_user.id
    ).first()
    if session_obj is None:
        return jsonify({"error": "Conversation session not found."}), 404

    pending_by_msg = {
        p.message_id: p
        for p in PendingAction.query.filter_by(
            session_id=session_id, user_id=g.current_user.id
        ).all()
        if p.message_id is not None
    }

    return (
        jsonify(
            {
                "session": session_obj.to_dict(),
                "messages": [
                    m.to_dict(pending_action=pending_by_msg.get(m.id))
                    for m in session_obj.messages
                ],
            }
        ),
        200,
    )


@chatbot_bp.route("/sessions/<session_id>", methods=["DELETE"])
@login_required
def delete_session(session_id: str):
    session_obj = ChatSession.query.filter_by(
        id=session_id, user_id=g.current_user.id
    ).first()
    if session_obj is None:
        return jsonify({"error": "Conversation session not found."}), 404

    db.session.delete(session_obj)
    db.session.commit()
    return jsonify({"message": "Conversation cleared successfully."}), 200


@chatbot_bp.route("/sessions", methods=["DELETE"])
@login_required
def clear_all_sessions():
    sessions = ChatSession.query.filter_by(user_id=g.current_user.id).all()
    for s in sessions:
        db.session.delete(s)
    db.session.commit()
    return jsonify({"message": "All FIN-G conversations cleared."}), 200
