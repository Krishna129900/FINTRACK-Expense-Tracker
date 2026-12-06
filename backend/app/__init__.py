from flask import Flask, jsonify
from sqlalchemy import event, text
from werkzeug.exceptions import HTTPException
from app.extensions import cors, db
from app.routes.analytics import analytics_bp
from app.routes.auth import auth_bp
from app.routes.budgets import budgets_bp
from app.routes.chatbot import chatbot_bp
from app.routes.notifications import notifications_bp
from app.routes.profile import profile_bp
from app.routes.receipts import receipts_bp
from app.routes.reports import reports_bp
from app.routes.transactions import transactions_bp
from config import Config


def create_app(config_class=Config) -> Flask:
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_class)

    db.init_app(app)
    cors.init_app(
        app,
        resources={r"/api/*": {"origins": app.config.get("CORS_ORIGINS", ["*"])}},
        supports_credentials=True,
        expose_headers=["Content-Disposition", "X-Export-Count"],
    )

    # Register blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(transactions_bp)
    app.register_blueprint(budgets_bp)
    app.register_blueprint(analytics_bp)
    app.register_blueprint(reports_bp)
    app.register_blueprint(profile_bp)
    app.register_blueprint(notifications_bp)
    app.register_blueprint(chatbot_bp)
    app.register_blueprint(receipts_bp)

    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({"status": "ok", "service": "FINTRACK API"}), 200

    # Uniform JSON error responses
    @app.errorhandler(HTTPException)
    def handle_http_exception(err: HTTPException):
        return jsonify({"error": err.description or err.name}), err.code

    @app.errorhandler(Exception)
    def handle_unexpected_error(err: Exception):
        app.logger.exception("Unhandled server exception: %s", err)
        return jsonify({"error": "An unexpected server error occurred."}), 500

    with app.app_context():
        # Import models so SQLAlchemy registers metadata before create_all
        from app import models  # noqa: F401

        if app.config["SQLALCHEMY_DATABASE_URI"].startswith("sqlite"):
            @event.listens_for(db.engine, "connect")
            def _set_sqlite_pragma(dbapi_connection, _connection_record):
                cursor = dbapi_connection.cursor()
                cursor.execute("PRAGMA foreign_keys=ON")
                cursor.close()

            db.create_all()
        elif app.config["SQLALCHEMY_DATABASE_URI"].startswith("postgresql"):
            with db.engine.begin() as conn:
                conn.execute(text("SELECT pg_advisory_xact_lock(74839201)"))
                db.metadata.create_all(bind=conn)
        else:
            db.create_all()

    return app
