import Image from "next/image";
import { getTranslator } from "../../lib/locale-server";
import { SocialLinks } from "../layout/social-links";
import styles from "./community-social.module.css";

export async function CommunitySocial() {
  const t = await getTranslator();
  return (
    <section className={`shell ${styles.section}`} aria-labelledby="community-social-title">
      <div className={styles.card}>
        <div className={styles.art}>
          <Image
            className={styles.photo}
            src="/sections/community-v2.webp"
            alt={t("Independent makers building together")}
            fill
            sizes="(max-width: 760px) calc(100vw - 36px), 620px"
          />
          <div className={styles.brandBadge} aria-hidden="true">
            <Image src="/brand/vhouse-community-mark-v3.png" alt="" width={38} height={38} />
            <span>vhouse community</span>
          </div>
        </div>
        <div className={styles.content}>
          <p className={styles.eyebrow}>{t("The community, everywhere")}</p>
          <h2 id="community-social-title">{t("Keep up with the community")}</h2>
          <p className={styles.description}>{t("Join the conversation, follow new launches, and see what we are building together.")}</p>
          <SocialLinks label={t("Social links")} />
        </div>
      </div>
    </section>
  );
}
