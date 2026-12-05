from flask import Blueprint, g, jsonify, request
from app.services.analytics_service import (
    get_category_analytics,
    get_dashboard_summary,
    get_time_series_analytics,
)
from app.services.auth_service import login_required

analytics_bp = Blueprint("analytics", __name__, url_prefix="/api/analytics")


@analytics_bp.route("/summary", methods=["GET"])
@login_required
def summary():
    range_key = request.args.get("range")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")

    data, err = get_dashboard_summary(
        g.current_user.id,
        range_key=range_key,
        start_date_str=start_date,
        end_date_str=end_date,
    )
    if err:
        return jsonify({"error": err}), 400
    return jsonify(data), 200


@analytics_bp.route("/categories", methods=["GET"])
@login_required
def categories():
    range_key = request.args.get("range", "30d")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")

    data, err = get_category_analytics(
        g.current_user.id,
        range_key=range_key,
        start_date_str=start_date,
        end_date_str=end_date,
    )
    if err:
        return jsonify({"error": err}), 400
    return jsonify(data), 200


@analytics_bp.route("/monthly", methods=["GET"])
@login_required
def monthly():
    range_key = request.args.get("range", "6m")
    start_date = request.args.get("start_date")
    end_date = request.args.get("end_date")

    data, err = get_time_series_analytics(
        g.current_user.id,
        range_key=range_key,
        start_date_str=start_date,
        end_date_str=end_date,
    )
    if err:
        return jsonify({"error": err}), 400
    return jsonify(data), 200
