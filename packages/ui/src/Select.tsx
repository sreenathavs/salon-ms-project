import type { ChangeEventHandler } from "react";

export interface SelectOption {
  /** Submitted value. */
  value: string;
  /** Visible label. */
  label: string;
}

export interface SelectProps {
  /** Field label shown above the control. */
  label?: string;
  /** Options to choose from. */
  options: SelectOption[];
  /** Controlled value. */
  value?: string;
  /** Uncontrolled initial value. */
  defaultValue?: string;
  /** Form field name. */
  name?: string;
  /** Disable the control. */
  disabled?: boolean;
  /** Change handler. */
  onChange?: ChangeEventHandler<HTMLSelectElement>;
}

/**
 * A labelled dropdown styled to match the text fields. Unlike the inputs it
 * sizes to its content, so it sits comfortably in inline filter rows.
 */
export function Select({ label, options, value, defaultValue, name, disabled, onChange }: SelectProps) {
  return (
    <label className="ds-field">
      {label ? (
        <span className="ds-field-label" style={{ display: "block", marginBottom: 6 }}>
          {label}
        </span>
      ) : null}
      <select
        className="ds-select"
        value={value}
        defaultValue={defaultValue}
        name={name}
        disabled={disabled}
        onChange={onChange}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
