'use client';

import { useState } from 'react';

interface CopyIdButtonProps {
  label: string;
  value: string;
}

export function CopyIdButton({ label, value }: CopyIdButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback for restricted clipboard contexts
      window.prompt(`Copy ${label}:`, value);
    }
  };

  return (
    <button
      type="button"
      className="copy-chip"
      onClick={() => void handleCopy()}
      title={`Copy ${label}: ${value}`}
    >
      <span className="copy-chip-label">{label}:</span>
      <code>{value}</code>
      <span className="copy-chip-action">{copied ? 'Copied!' : 'Copy'}</span>
    </button>
  );
}
