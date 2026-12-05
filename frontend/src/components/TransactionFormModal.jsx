import TransactionForm from "./TransactionForm";
import Modal from "./ui/Modal";

export default function TransactionFormModal({
  isOpen,
  onClose,
  initialData = null,
  defaultType = "expense",
  onSuccess,
}) {
  const isEditing = Boolean(initialData?.id);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Transaction" : "Add New Transaction"}
      subtitle={
        isEditing
          ? "Update transaction details and recalculate balances automatically."
          : "Record a new income or expense entry in INR (₹)."
      }
      maxWidth="max-w-xl"
    >
      <TransactionForm
        initialData={initialData}
        defaultType={defaultType}
        onCancel={onClose}
        onSuccess={(res) => {
          onSuccess?.(res);
          onClose();
        }}
      />
    </Modal>
  );
}
