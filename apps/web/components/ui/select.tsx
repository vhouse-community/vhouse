"use client";

// Adapted from the shadcn/ui New York Radix Select registry for ShipIR's CSS modules.
import { Select } from "radix-ui";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import styles from "./select.module.css";

export function FilterSelect({ label, value, onChange, options }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [string, string])[];
}) {
  return (
    <Select.Root dir="rtl" value={value || "all"} onValueChange={(next) => onChange(next === "all" ? "" : next)}>
      <Select.Trigger className={styles.trigger} aria-label={label} data-slot="select-trigger">
        <span className={styles.label}>{label}</span>
        <Select.Value />
        <Select.Icon asChild><ChevronDown size={15} aria-hidden /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content position="popper" sideOffset={5} className={styles.content} data-slot="select-content">
          <Select.ScrollUpButton className={styles.scroll}><ChevronUp size={15} /></Select.ScrollUpButton>
          <Select.Viewport className={styles.viewport}>
            {options.map(([key, name]) => (
              <Select.Item key={key} value={key || "all"} className={styles.item}>
                <Select.ItemText>{name}</Select.ItemText>
                <Select.ItemIndicator><Check size={15} aria-hidden /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className={styles.scroll}><ChevronDown size={15} /></Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
