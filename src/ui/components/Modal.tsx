import React from 'react';
import {X} from 'lucide-react';

interface Props {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const Modal: React.FC<Props> = ({open, title, onClose, children}) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{backgroundColor: 'rgba(6, 3, 12, 0.76)'}}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="nw-panel w-full max-w-md max-h-[84vh] flex flex-col rounded-xl overflow-hidden"
        style={{boxShadow: 'var(--nw-shadow)'}}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h3 className="font-display text-base font-bold tracking-wide">{title}</h3>
          <button
            onClick={onClose}
            className="nw-btn-secondary p-1.5 rounded-lg"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="nw-scroll p-4 space-y-3">{children}</div>
      </div>
    </div>
  );
};
