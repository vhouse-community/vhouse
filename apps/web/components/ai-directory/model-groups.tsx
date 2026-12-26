"use client";

import { Boxes, Braces, Brain, Eye, FileCheck, FileQuestion, FileText, HardDriveDownload, LockKeyhole, Monitor, Wrench } from "lucide-react";
import { withQuery } from "../../lib/ai-directory";
import Link from "../ui/locale-link";
import { useFormats, useTranslator } from "../ui/locale-provider";
import styles from "./directory.module.css";

const groups = {
  "open-source": ["Open-source license", FileCheck],
  "open-weights": ["Open weights", HardDriveDownload],
  closed: ["Closed weights", LockKeyhole],
  local: ["Runs locally", Monitor],
  api: ["API available", Braces],
  reasoning: ["Reasoning", Brain],
  tools: ["Tool calling", Wrench],
  vision: ["Image input", Eye],
  "other-license": ["Other licenses", FileText],
  unknown: ["Unspecified", FileQuestion],
} as const;

export function ModelGroups({ counts, value, filters, onChange }: {
  counts: Record<string, number>;
  value: string;
  filters?: Record<string, string>;
  onChange?: (value: string) => void;
}) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const options = [
    ["", [onChange ? "All setups" : "All models", Boxes]] as const,
    ...Object.entries(groups).filter(([key]) => counts[key] || key === value),
  ];
  return (
    <div className={styles.modelGroups} role="group" aria-label={t("Model categories")}>
      {options.map(([key, [label, Icon]]) => {
        const content = <><Icon size={17} aria-hidden /><strong>{formatNumber(counts[key || "all"] ?? 0)}</strong><span>{t(label)}</span></>;
        return onChange
          ? <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{content}</button>
          : <Link key={key} href={withQuery("/tools/models", { ...filters, group: key })} aria-current={value === key || undefined} scroll={false}>{content}</Link>;
      })}
    </div>
  );
}
