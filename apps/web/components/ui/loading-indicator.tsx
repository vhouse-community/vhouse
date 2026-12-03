import styles from "./loading-indicator.module.css";

export function LoadingIndicator({ label }: { label: string }) {
  return (
    <div role="status" className={styles.loading}>
      <div className={styles.orbit} aria-hidden="true">
        <span className={styles.core} />
        <span className={styles.track}><span className={styles.satellite} /></span>
      </div>
      <span>{label}</span>
    </div>
  );
}
