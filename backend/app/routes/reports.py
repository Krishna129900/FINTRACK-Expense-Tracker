from datetime import date
from flask import Blueprint, Response, g, jsonify, request
from app.services.auth_service import login_required
from app.services.notification_service import create_notification
from app.services.report_service import build_transactions_csv, generate_report_summary

reports_bp = Blueprint("reports", __name__, url_prefix="/api/reports")


@reports_bp.route("/summary", methods=["GET"])
@login_required
def report_summary():
    data, err = generate_report_summary(
        user_id=g.current_user.id,
        period=request.args.get("period", "monthly"),
        start_date_str=request.args.get("start_date"),
        end_date_str=request.args.get("end_date"),
        category=request.args.get("category"),
        transaction_type=request.args.get("type"),
        search=request.args.get("search"),
    )
    if err:
        return jsonify({"error": err}), 400
    return jsonify(data), 200


@reports_bp.route("/export", methods=["GET"])
@login_required
def export_csv():
    period = request.args.get("period")
    csv_text, count, err = build_transactions_csv(
        user_id=g.current_user.id,
        period=period,
        start_date_str=request.args.get("start_date"),
        end_date_str=request.args.get("end_date"),
        category=request.args.get("category"),
        transaction_type=request.args.get("type"),
        search=request.args.get("search"),
    )
    if err:
        return jsonify({"error": err}), 400

    create_notification(
        user_id=g.current_user.id,
        title="Financial Report Exported",
        message=f"Exported {count} transaction{'s' if count != 1 else ''} to CSV.",
        notification_type="success",
        commit=True,
    )

    filename = f"fintrack-report-{date.today().isoformat()}.csv"
    return Response(
        csv_text,
        mimetype="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Export-Count": str(count),
        },
    )
