from datetime import datetime, timezone
from app.extensions import db


class ReceiptMetadata(db.Model):
    __tablename__ = "receipt_metadata"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    transaction_id = db.Column(
        db.Integer,
        db.ForeignKey("transactions.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    source_type = db.Column(db.String(20), nullable=False, default="gallery")
    merchant = db.Column(db.String(150), nullable=True, index=True)
    invoice_number = db.Column(db.String(100), nullable=True, index=True)
    transaction_reference = db.Column(db.String(120), nullable=True, index=True)
    transaction_time = db.Column(db.String(24), nullable=True)
    gst_amount = db.Column(db.Numeric(12, 2), nullable=True)
    confidence = db.Column(db.String(20), nullable=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    transaction = db.relationship(
        "Transaction",
        backref=db.backref("receipt_metadata", uselist=False, cascade="all, delete-orphan"),
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "transaction_id": self.transaction_id,
            "source_type": self.source_type,
            "merchant": self.merchant,
            "invoice_number": self.invoice_number,
            "transaction_reference": self.transaction_reference,
            "transaction_time": self.transaction_time,
            "gst_amount": float(self.gst_amount) if self.gst_amount is not None else None,
            "confidence": self.confidence,
        }
