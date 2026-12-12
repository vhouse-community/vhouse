"use client";

import { useLocale, useTranslator } from "./locale-provider";
import { direction } from "../../lib/locale";
import { useEffect, useId, useRef, useState } from "react";
import { Select } from "radix-ui";
import { CaretDownIcon, CaretUpIcon, CheckIcon } from "@phosphor-icons/react";
import styles from "./select.module.css";

// Radix renders a hidden native control for FormData and browser validation.
// Only the accessible trigger and themed popover are visible to the member.
const emptyOption = "__vhouse_empty_option__";

type SelectProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [string, string])[];
  name?: string;
  required?: boolean;
  disabled?: boolean;
  variant?: "filter" | "field";
};

export function FilterSelect({ label, value, onChange, options, name, required, disabled, variant = "filter" }: SelectProps) {
  const t = useTranslator();
  const dir = direction(useLocale());
  const trigger = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const [attempted, setAttempted] = useState(false);
  const invalid = attempted && required && !value;
  useEffect(() => {
    const form = trigger.current?.closest("form");
    if (!form || !name || !required) return;
    function handleInvalid(event: Event) {
      if (event.target instanceof HTMLSelectElement && event.target.name === name) {
        event.preventDefault();
        setAttempted(true);
        trigger.current?.focus();
      }
    }
    form.addEventListener("invalid", handleInvalid, true);
    return () => form.removeEventListener("invalid", handleInvalid, true);
  }, [name, required]);
  const placeholder = options.find(([key]) => key === "")?.[1] ?? t("Select an option");
  return (
    <Select.Root dir={dir} name={name} value={value || (!name ? emptyOption : "")} required={required} disabled={disabled}
      onValueChange={(next) => onChange(next === emptyOption ? "" : next)}>
      <Select.Trigger ref={trigger} type="button" className={`${styles.trigger} ${variant === "field" ? styles.field : ""}`}
        aria-label={label} aria-required={required || undefined} aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined} data-slot="select-trigger">
        {variant === "filter" && <span className={styles.label} aria-hidden>{label}</span>}
        <span className={styles.value}><Select.Value placeholder={placeholder} /></span>
        <Select.Icon className={styles.icon}><CaretDownIcon size={16} weight="bold" aria-hidden /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content position="popper" sideOffset={6} collisionPadding={12} className={`dropdown-panel ${styles.content}`} data-slot="select-content">
          <Select.ScrollUpButton className={styles.scroll}><CaretUpIcon size={16} weight="bold" aria-hidden /></Select.ScrollUpButton>
          <Select.Viewport className={styles.viewport}>
            {options.filter(([key]) => key !== "" || !required).map(([key, text]) => (
              <Select.Item key={key} value={key || emptyOption} className={styles.item}>
                <Select.ItemText><bdi>{text}</bdi></Select.ItemText>
                <Select.ItemIndicator className={styles.check}><CheckIcon size={16} weight="bold" aria-hidden /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className={styles.scroll}><CaretDownIcon size={16} weight="bold" aria-hidden /></Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
      {invalid && <span className={styles.error} id={errorId} role="alert">{t("Select an option")}</span>}
    </Select.Root>
  );
}
