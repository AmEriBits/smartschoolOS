"use client";

import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

type OptionProps = {
  value?: string;
  disabled?: boolean;
  children?: ReactNode;
};

type DropdownSelectProps = {
  children: ReactNode;
  className?: string;
  defaultValue?: string;
  disabled?: boolean;
  emptyMessage?: string;
  id?: string;
  name?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  value?: string;
};

function textContent(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textContent(node.props.children);
  return "";
}

export function DropdownSelect({
  children,
  className,
  defaultValue = "",
  disabled = false,
  emptyMessage = "No options available yet.",
  id,
  name,
  onValueChange,
  placeholder,
  required = false,
  value,
}: DropdownSelectProps) {
  const generatedId = useId();
  const listboxId = `${generatedId}-options`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const controlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedValue = controlled ? value : uncontrolledValue;

  const parsedOptions = Children.toArray(children).flatMap((child) => {
    if (!isValidElement<OptionProps>(child) || child.type !== "option") return [];
    const label = textContent(child.props.children).trim();
    return [{
      value: child.props.value ?? label,
      label,
      disabled: child.props.disabled ?? false,
    }];
  });
  const placeholderOption = parsedOptions.find((option) => option.value === "" && option.disabled);
  const options = parsedOptions.filter((option) => option !== placeholderOption);
  const selectedOption = options.find((option) => option.value === selectedValue);
  const enabledIndices = options.flatMap((option, index) => option.disabled ? [] : [index]);
  const selectedIndex = options.findIndex((option) => option.value === selectedValue && !option.disabled);
  const label = selectedOption?.label ?? placeholder ?? placeholderOption?.label ?? "Select an option";

  useEffect(() => {
    if (!open) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  useEffect(() => {
    if (open) {
      document.getElementById(`${listboxId}-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, listboxId, open]);

  function openOptions(index = selectedIndex) {
    const nextIndex = index >= 0 ? index : enabledIndices[0] ?? 0;
    setActiveIndex(nextIndex);
    setOpen(true);
  }

  function selectOption(option: (typeof options)[number]) {
    if (option.disabled) return;
    if (!controlled) setUncontrolledValue(option.value);
    if (option.value !== selectedValue) rootRef.current?.dispatchEvent(new CustomEvent("smartschools:form-edited", { bubbles: true }));
    onValueChange?.(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (!open) {
        openOptions(step > 0 ? selectedIndex : selectedIndex < 0 ? enabledIndices.at(-1) : selectedIndex);
        return;
      }
      const activePosition = enabledIndices.indexOf(activeIndex);
      const nextPosition = (activePosition + step + enabledIndices.length) % enabledIndices.length;
      setActiveIndex(enabledIndices[nextPosition] ?? 0);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      if (!open) return;
      event.preventDefault();
      setActiveIndex(event.key === "Home" ? enabledIndices[0] ?? 0 : enabledIndices.at(-1) ?? 0);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) {
        openOptions();
        return;
      }
      const activeOption = options[activeIndex];
      if (activeOption) selectOption(activeOption);
    }
  }

  return (
    <div
      className={`ss-dropdown${className ? ` ${className}` : ""}`}
      data-open={open ? "true" : undefined}
      ref={rootRef}
    >
      <button
        aria-activedescendant={open ? `${listboxId}-option-${activeIndex}` : undefined}
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-required={required || undefined}
        className="ss-dropdown-trigger"
        disabled={disabled}
        id={id}
        onClick={() => open ? setOpen(false) : openOptions()}
        onKeyDown={handleKeyDown}
        ref={triggerRef}
        role="combobox"
        type="button"
      >
        <span className={!selectedOption ? "ss-dropdown-placeholder" : undefined}>{label}</span>
        <svg aria-hidden="true" className="ss-dropdown-chevron" viewBox="0 0 16 16">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      <input
        aria-hidden="true"
        className="ss-dropdown-validation"
        disabled={disabled}
        name={name}
        onInvalid={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
          openOptions();
        }}
        readOnly
        required={required}
        tabIndex={-1}
        type="text"
        value={selectedValue}
      />
      {open ? (
        <div
          className="ss-dropdown-menu"
          id={listboxId}
          role="listbox"
        >
          {options.length ? options.map((option, index) => (
            <div
              aria-disabled={option.disabled || undefined}
              aria-selected={option.value === selectedValue}
              className="ss-dropdown-option"
              data-active={index === activeIndex ? "true" : undefined}
              id={`${listboxId}-option-${index}`}
              key={`${option.value}-${index}`}
              onClick={(event) => {
                event.preventDefault();
                selectOption(option);
              }}
              onPointerMove={() => setActiveIndex(index)}
              role="option"
            >
              <span>{option.label}</span>
              {option.value === selectedValue ? <span aria-hidden="true" className="ss-dropdown-check">✓</span> : null}
            </div>
          )) : <div className="ss-dropdown-empty" role="status">{emptyMessage}</div>}
        </div>
      ) : null}
    </div>
  );
}
