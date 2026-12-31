import Modal from './Modal.jsx';

export default function ConfirmDialog({
  open,
  title = 'Xác nhận thao tác',
  message = '',
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal open={open} onClose={loading ? undefined : onCancel} title={title} maxWidth="max-w-md">
      <p className="text-sm leading-relaxed text-muted-strong">{message}</p>
      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-border-subtle pt-4">
        <button
          type="button"
          disabled={loading}
          onClick={onCancel}
          className="border border-border bg-canvas px-4 py-2 text-xs font-medium tracking-[0.12em] text-ink uppercase transition-colors hover:bg-alabaster disabled:opacity-50"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onConfirm}
          className={`px-5 py-2 text-xs font-medium tracking-[0.12em] text-canvas uppercase transition-colors disabled:opacity-50 ${
            danger ? 'bg-danger hover:bg-danger/90' : 'bg-ink hover:bg-ink/85'
          }`}
        >
          {loading ? 'Đang xử lý...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
