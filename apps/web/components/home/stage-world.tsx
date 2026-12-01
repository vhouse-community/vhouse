import type { Stage } from "../../lib/types";
import styles from "./home.module.css";

function WorldObject({ stage }: { stage: Stage }) {
  switch (stage) {
    case "idea":
      return (
        <>
          <g className={styles.float} stroke="currentColor" strokeLinejoin="round">
            <path d="m109 28 22 22-9 24-13 12-13-12-9-24Z" fill="currentColor" fillOpacity=".21" />
            <path d="m109 28 9 22-9 36-9-36Zm-22 22 22 9 22-9m-22 9v27" />
          </g>
          <path className={styles.twinkle} d="M147 29v12m-6-6h12M74 66v8m-4-4h8" stroke="currentColor" />
        </>
      );
    case "building":
      return (
        <g stroke="currentColor" strokeLinejoin="round">
          <path d="m110 60 26 13v24l-26 12-26-12V73Zm-26 13 26 12 26-12m-26 12v24" fill="currentColor" fillOpacity=".12" />
          <g className={styles.assemble}>
            <path d="m110 28 21 11v16l-21 10-21-10V39Zm-21 11 21 10 21-10m-21 10v16" fill="currentColor" fillOpacity=".18" />
          </g>
          <path d="m94 70 16-8 16 8m-16-5v12m-12-6h24" strokeDasharray="2 3" opacity=".5" />
        </g>
      );
    case "beta":
      return (
        <g stroke="currentColor" strokeLinejoin="round">
          <path d="M86 41l47-3 13 8v35l-10 7-57-7V48Zm47-3v50" fill="currentColor" fillOpacity=".12" />
          <path d="M84 49l43-5v34l-43-2Zm17 35v8l-10 5 30 2 12-5-20-3v-5" fill="currentColor" fillOpacity=".12" />
          <path d="m94 56 5 4-5 5m10 2h9" strokeWidth="1.4" />
          <path className={styles.twinkle} d="M117 67h4" strokeWidth="1.4" />
        </g>
      );
    case "live":
      return (
        <>
          <g className={styles.rocket} stroke="currentColor" strokeLinejoin="round">
            <path d="M110 29c13 9 16 20 13 36l-5 16h-16l-5-16c-3-16 0-27 13-36Z" fill="currentColor" fillOpacity=".18" />
            <path d="m97 63-10 11v13l15-6m21-18 10 11v13l-15-6m-15 3 7 12 7-12" fill="currentColor" fillOpacity=".12" />
            <circle cx="110" cy="55" r="5" />
          </g>
          <path className={styles.twinkle} d="M108 99v12m9-14v8m-15-8v6" stroke="currentColor" strokeDasharray="1 3" />
        </>
      );
    case "growing":
      return (
        <g stroke="currentColor" strokeLinejoin="round">
          <path d="m110 104-34-15 34-16 34 16Zm-34-15v10l34 15 34-15V89m-34 15v10" fill="currentColor" fillOpacity=".14" />
          <path d="M110 98V51c-2-8-7-13-16-14 0 12 6 19 16 19m0 11c0-12 6-20 18-23 1 13-6 22-18 24m0 16c-2-10-9-17-20-20 0 14 7 21 20 21" fill="currentColor" fillOpacity=".2" />
          <path className={styles.seedling} d="M127 91V74c2-6 6-9 12-9-1 7-5 10-12 11" fill="currentColor" fillOpacity=".2" />
        </g>
      );
    case "open-source":
      return (
        <g fill="currentColor" fillOpacity=".17" stroke="currentColor" strokeLinejoin="round">
          <path className={styles.gear} d="M89 37h8l2 6 5 2 6-3 6 6-3 6 2 5 6 2v8l-6 2-2 5 3 6-6 6-6-3-5 2-2 6h-8l-2-6-5-2-6 3-6-6 3-6-2-5-6-2v-8l6-2 2-5-3-6 6-6 6 3 5-2Z" />
          <circle cx="93" cy="65" r="11" fill="#161a19" />
          <path className={styles.smallGear} d="M132 69h6l1 4 4 2 4-2 4 4-2 4 2 4 4 1v6l-4 1-2 4 2 4-4 4-4-2-4 2-1 4h-6l-1-4-4-2-4 2-4-4 2-4-2-4-4-1v-6l4-1 2-4-2-4 4-4 4 2 4-2Z" />
          <circle cx="135" cy="89" r="8" fill="#161a19" />
        </g>
      );
  }
}

export function StageWorld({ stage }: { stage: Stage }) {
  return (
    <svg viewBox="0 0 220 130" aria-hidden="true" className={styles.worldSvg}>
      <g stroke="currentColor" fill="none">
        <ellipse cx="110" cy="104" rx="65" ry="15" opacity=".18" />
        <ellipse cx="110" cy="104" rx="46" ry="10" opacity=".31" strokeDasharray="2 4" />
        <path d="M31 93v-6h6m146 0h6v6m0 15v6h-6m-146 0h-6v-6M109 21v-5m-3 2.5h6" opacity=".46" />
      </g>
      <WorldObject stage={stage} />
    </svg>
  );
}
