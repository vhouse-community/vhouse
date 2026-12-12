"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ArrowFatUpIcon } from "@phosphor-icons/react";
import { FilterSelect } from "../../components/ui/select";
import styles from "./font-lab.module.css";

const persian = [
  ["Vazirmatn Variable", "Vazirmatn (current)"],
  ["Estedad Variable", "Estedad"],
  ["IBM Plex Sans Arabic", "IBM Plex Sans Arabic"],
  ["Noto Sans Arabic Variable", "Noto Sans Arabic"],
  ["Readex Pro Variable", "Readex Pro"],
  ["Alexandria Variable", "Alexandria"],
] as const;
const latin = [
  ["Atkinson Hyperlegible Next Variable", "Atkinson Hyperlegible Next (current)"],
  ["Inter Variable", "Inter"],
  ["Geist Variable", "Geist"],
  ["Manrope Variable", "Manrope"],
  ["Figtree Variable", "Figtree"],
] as const;
const storageKey = "vhouse:font-lab";

export function FontLab() {
  const [fa, setFa] = useState<string>(persian[0][0]);
  const [en, setEn] = useState<string>(latin[0][0]);
  const [size, setSize] = useState("16");

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as { fa?: string; en?: string };
      if (persian.some(([key]) => key === saved.fa)) setFa(saved.fa!);
      if (latin.some(([key]) => key === saved.en)) setEn(saved.en!);
    } catch { /* ignore bad storage */ }
  }, []);
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify({ fa, en })); } catch { /* storage unavailable */ } }, [fa, en]);

  const style = { "--lab-fa": `"${fa}"`, "--lab-en": `"${en}"`, "--lab-size": `${size}px` } as CSSProperties;
  return (
    <div className={`shell ${styles.lab}`} style={style}>
      <header className={styles.header} dir="ltr" lang="en">
        <h1>Typography lab</h1>
        <p>Compare Persian and Latin pairings on vhouse content. Your choice is saved in this browser only.</p>
        <div className={styles.controls}>
          <FilterSelect label="Persian" value={fa} onChange={setFa} options={persian} />
          <FilterSelect label="Latin" value={en} onChange={setEn} options={latin} />
          <FilterSelect label="Body size" value={size} onChange={setSize} options={[["15", "15px"], ["16", "16px"], ["17", "17px"], ["18", "18px"]]} />
        </div>
      </header>

      <section className={styles.sample} dir="rtl" lang="fa" aria-label="Persian sample">
        <p className={styles.kicker}>هفتهٔ لانچ · ۲۲ تا ۲۸ آذر</p>
        <h2 className={styles.display}>محصولی که ساختی را به سازنده‌های ایرانی نشان بده</h2>
        <p className={styles.lead}>وی‌هاوس جایی است برای لانچ پروژه، گرفتن بازخورد و پیدا کردن هم‌تیمی. هر هفته از شنبه تا جمعه به وقت تهران.</p>
        <article className={styles.card}>
          <span className={styles.icon} aria-hidden>ک</span>
          <div>
            <h3>کتاب‌یار</h3>
            <p>دستیار هوشمند برای خلاصه‌کردن کتاب‌های فارسی، با پشتیبانی از <bdi lang="en">EPUB</bdi> و <bdi lang="en">PDF</bdi></p>
            <ul className={styles.tags}><li>هوش مصنوعی</li><li><bdi lang="en">Next.js</bdi></li><li>نسخهٔ بتا</li></ul>
          </div>
          <span className={styles.vote}><ArrowFatUpIcon size={18} weight="fill" aria-hidden />۱۲۸</span>
        </article>
        <h3 className={styles.heading}>چرا روی وب‌اپ کار کردیم، نه اپ بومی</h3>
        <p className={styles.body}>
          بعد از سه ماه گفت‌وگو با کاربران فهمیدیم بیشترشان از گوشی وارد می‌شوند و حوصلهٔ نصب ندارند. برای همین نسخهٔ <bdi lang="en">PWA</bdi> را
          اول ساختیم؛ زمان بارگذاری به زیر ۱٫۵ ثانیه رسید و نرخ ثبت‌نام ۴۲٪ بیشتر شد. اعداد لاتین هم باید کنار متن درست بنشینند: 2026، v3.1.4، 99.9%.
        </p>
        <div className={styles.row}><button type="button" className="button primary">ثبت پروژه</button><button type="button" className="button">ذخیره پیش‌نویس</button></div>
      </section>

      <section className={styles.sample} dir="ltr" lang="en" aria-label="Latin sample">
        <p className={styles.kicker}>Launch week · Dec 12–18</p>
        <h2 className={styles.display}>Show what you built to Iranian makers</h2>
        <p className={styles.lead}>Launch a product, find testers, and keep your project page discoverable long after launch week.</p>
        <p className={styles.body}>
          The quick brown fox jumps over the lazy dog. 0123456789 — Il1| O0 rn/m. Pairing check with Persian inside a Latin line:
          <bdi lang="fa" dir="rtl"> سازندهٔ مستقل </bdi> and back again.
        </p>
        <pre className={styles.code}>npm run dev:production-copy</pre>
      </section>
    </div>
  );
}
