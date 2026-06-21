"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      style={{
        padding: "10px 16px",
        borderRadius: 12,
        border: "1px solid var(--border)",
        background: "transparent",
        color: "var(--fg)",
        fontWeight: 600,
        fontSize: 14,
        cursor: "pointer",
      }}
    >
      🖨 Print
    </button>
  );
}
