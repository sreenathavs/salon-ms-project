import type { ChangeEventHandler } from "react";

export interface TextAreaProps {
  /** Field label shown above the textarea. */
  label?: string;
  /** Optional helper text shown under the textarea. */
  hint?: string;
  /** Placeholder text. */
  placeholder?: string;
  /** Controlled value. */
  value?: string;
  /** Uncontrolled initial value. */
  defaultValue?: string;
  /** Form field name. */
  name?: string;
  /** Visible rows. */
  rows?: number;
  /** Disable input. */
  disabled?: boolean;
  /** Change handler. */
  onChange?: ChangeEventHandler<HTMLTextAreaElement>;
}

/**
 * A labelled multi-line text input, vertically resizable, sharing the
 * design-system field styling and focus ring.
 */
export function TextArea({
  label,
  hint,
  placeholder,
  value,
  defaultValue,
  name,
  rows = 4,
  disabled,
  onChange,
}: TextAreaProps) {
  return (
    <label className="ds-field">
      {label ? (
        <span className="ds-field-label" style={{ display: "block", marginBottom: 6 }}>
          {label}
        </span>
      ) : null}
      <textarea
        className="ds-textarea"
        placeholder={placeholder}
        value={value}
        defaultValue={defaultValue}
        name={name}
        rows={rows}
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
