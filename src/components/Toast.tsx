import React from 'react';
import { Check, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error';
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const Toast: React.FC<ToastProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  const isError = toast.tone === 'error';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 animate-toast-in max-w-sm"
    >
      <div
        className={`flex items-center gap-2.5 px-4 py-2.5 rounded-lg border text-sm font-medium shadow-lg ${
          isError
            ? 'bg-[#1c1214] border-[#f85149]/50 text-[#f85149]'
            : 'bg-[#161b22] border-[#30363d] text-[#e6edf3]'
        }`}
      >
        {isError ? (
          <AlertCircle className="w-4 h-4 shrink-0 text-[#f85149]" />
        ) : (
          <Check className="w-4 h-4 shrink-0 text-[#3fb950]" />
        )}
        <span className="flex-1 leading-snug">{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tancar notificació"
          className="text-[#7d8590] hover:text-[#e6edf3] transition-colors p-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
