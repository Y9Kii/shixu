import { useRef } from "react";
import { OverlaySurface } from "../shared/OverlaySurface";

export function ConfirmDialog({
  title,
  description,
  confirm,
  cancel = "取消",
  busy = false,
  error,
  onConfirm,
  onCancel,
  className,
}: {
  title: string;
  description: string;
  confirm: string;
  cancel?: string;
  busy?: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
  className?: string;
}) {
  const cancelButton = useRef<HTMLButtonElement>(null);
  return (
    <OverlaySurface
      open
      title={title}
      variant="dialog"
      className={className}
      dismissOnBackdrop={false}
      initialFocusRef={cancelButton}
      onClose={() => {
        if (!busy) onCancel();
      }}
    >
      <p>{description}</p>
      {error && (
        <div role="alert" className="error-message">
          {error}
        </div>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="secondary-button"
          ref={cancelButton}
          disabled={busy}
          onClick={onCancel}
        >
          {cancel}
        </button>
        <button
          type="button"
          className="primary-button"
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? "正在处理…" : confirm}
        </button>
      </div>
    </OverlaySurface>
  );
}
