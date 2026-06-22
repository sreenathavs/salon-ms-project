import type { ChangeEventHandler } from "react";

export interface TextFieldProps {
  /** Field label shown above the input. */
  label?: string;
  /** Optional helper text shown under the input. */
  hint?: string;
  /** Input type (`text`, `email`, `tel`, `password`, …). */
  type?: string;
  /** Placeholder text. */
  placeholder?: string;
  /** Controlled value. */
  value?: string;
  /** Uncontrolled initial value. */
  defaultValue?: string;
  /** Form field name. */
  name?: string;
  /** Disable input. */
  disabled?: boolean;
  /** Change handler. */
  onChange?: ChangeEventHandler<HTMLInputElement>;
}

/**
 * A labelled text input with the design-system focus ring. Pairs a `label`
 * and optional `hint` with a full-width field; supports any HTML input `type`.
 */
export function TextField({
  label,
  hint,
  type = "text",
  placeholder,
  value,
  defaultValue,
  name,
  disabled,
  onChange,
}: TextFieldProps) {
  return (
    <label className="ds-field">
      {label ? (
        <span className="ds-field-label" style={{ display: "block", marginBottom: 6 }}>
          {label}
        </span>
      ) : null}
      <input
        className="ds-input"
        type={type}
        placeholder={placeholder}
        value={value}
        defaultValue={defaultValue}
        name={name}
        disabled={disabled}
        onChange={onChange}
      />
      {hint ? (
        <span className="ds-field-hint" style={{ display: "block", marginTop: 6 }}>
          {hint}
        </span>
      ) : null}
    </label>
  );
}
