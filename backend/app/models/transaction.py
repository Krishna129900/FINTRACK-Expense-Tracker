from datetime import datetime, timezone
from app.extensions import db


class Transaction(db.Model):
    __tablename__ = "transactions"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    transaction_type = db.Column(db.String(20), nullable=False)
    amount = db.Column(db.Numeric(12, 2), nullable=False)
    category = db.Column(db.String(60), nullable=False, index=True)
    description = db.Column(db.String(255), nullable=False)
    payment_method = db.Column(db.String(60), nullable=False)
    transaction_date = db.Column(db.Date, nullable=False, index=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    __table_args__ = (
        db.CheckConstraint(
            "transaction_type IN ('income', 'expense')",
            name="ck_transactions_type",
        ),
        db.CheckConstraint("amount > 0", name="ck_transactions_positive_amount"),
    )

    user = db.relationship("User", back_populates="transactions")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "transaction_type": self.transaction_type,
            "amount": float(self.amount),
            "category": self.category,
            "description": self.description,
            "payment_method": self.payment_method,
            "transaction_date": self.transaction_date.isoformat(),
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
