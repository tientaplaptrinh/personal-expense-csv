import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}: EmptyStateProps) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D6D3CB] bg-white px-6 py-12 text-center"
      data-testid="empty-state"
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#E4E2DC] bg-[#F7F6F3] text-[#5C6166]">
        {icon}
      </div>
      <h2 className="text-lg font-semibold text-[#1A1D1F]">{title}</h2>
      <p className="mt-2 max-w-md text-sm text-[#5C6166]">{description}</p>
      {(actionLabel || secondaryLabel) && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-lg bg-[#17191C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#2C3035]"
            >
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-lg border border-[#D6D3CB] bg-white px-4 py-2 text-sm font-medium text-[#1A1D1F] transition-colors hover:bg-[#F7F6F3]"
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
