"use client";

import { useId, useState, type InputHTMLAttributes } from "react";

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: string;
};

export function PasswordInput({ id, label, ...inputProps }: PasswordInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);

  return (
    <div className="ss-password-control">
      <label htmlFor={inputId}>{label}</label>
      <span className="ss-password-field">
        <input {...inputProps} id={inputId} type={visible ? "text" : "password"} />
        <button
          aria-controls={inputId}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="ss-password-toggle"
          onClick={() => setVisible((current) => !current)}
          type="button"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20">
            <path d="M2 10s2.8-5 8-5 8 5 8 5-2.8 5-8 5-8-5-8-5Z" />
            <circle cx="10" cy="10" r="2.2" />
            {visible ? null : <path d="m3 17 14-14" />}
          </svg>
        </button>
      </span>
    </div>
  );
}
