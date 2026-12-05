from datetime import datetime, timezone
from app.extensions import db


class Budget(db.Model):
    __tablename__ = "budgets"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    category = db.Column(db.String(60), nullable=False)
    amount = db.Column(db.Numeric(12, 2), nullable=False)
    month = db.Column(db.Integer, nullable=False)
    year = db.Column(db.Integer, nullable=False)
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

    __table_args__ = (
        db.UniqueConstraint(
            "user_id",
            "category",
            "month",
            "year",
            name="uq_budgets_user_cat_month_year",
        ),
        db.CheckConstraint("amount > 0", name="ck_budgets_positive_amount"),
        db.CheckConstraint("month >= 1 AND month <= 12", name="ck_budgets_valid_month"),
        db.CheckConstraint("year >= 2000 AND year <= 2100", name="ck_budgets_valid_year"),
    )

    user = db.relationship("User", back_populates="budgets")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "category": self.category,
            "amount": float(self.amount),
            "month": self.month,
            "year": self.year,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
