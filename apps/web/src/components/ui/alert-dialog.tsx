import { AlertTriangle } from 'lucide-react';
import { Button } from './button';
import { ModalPortal } from './modal-portal';

export interface AlertDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive';
  loading?: boolean;
}

export function AlertDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'destructive',
  loading = false,
}: AlertDialogProps) {
  return (
    <ModalPortal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-md"
      closeOnBackdrop={!loading}
    >
      <div className="flex items-start gap-4">
        <div
          className={
            variant === 'destructive'
              ? 'p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 shrink-0'
              : 'p-2.5 rounded-xl bg-primary/10 text-primary shrink-0'
          }
        >
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-base font-bold text-foreground">{title}</h3>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {description}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 mt-6">
        <Button variant="outline" onClick={onClose} disabled={loading}>
          {cancelLabel}
        </Button>
        <Button
          variant={variant === 'destructive' ? 'destructive' : 'default'}
          onClick={onConfirm}
          disabled={loading}
        >
          {loading ? 'Procesando...' : confirmLabel}
        </Button>
      </div>
    </ModalPortal>
  );
}
