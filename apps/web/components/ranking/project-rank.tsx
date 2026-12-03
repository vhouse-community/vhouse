"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import { useEffect, useRef } from "react";
import { motion, useAnimationControls, useReducedMotion } from "motion/react";
import { PiCrownSimpleFill, PiDiamondFill, PiFireFill, PiLightningFill, PiPlantFill, PiRocketLaunchFill } from "react-icons/pi";
import { getProjectLevel } from "../../lib/project-ranking";

import styles from "./ranking.module.css";

const tierMotion = [
  { scale: [1, 1.1, 1], rotate: [0, -8, 0], y: [0, -2, 0] },
  { scale: [1, 1.13, 1], rotate: [0, 0, 0], y: [0, -8, 0] },
  { scale: [1, .9, 1.18, 1], rotate: [0, 15, -8, 0], y: [0, 0, -3, 0] },
  { scale: [1, .93, 1.19, 1], rotate: [0, -9, 12, 0], y: [0, 2, -12, 0] },
  { scale: [1, 1.3, 1.08, 1], rotate: [0, -13, 8, 0], y: [0, -8, -3, 0] },
];

const tierIcons = [PiPlantFill, PiLightningFill, PiDiamondFill, PiRocketLaunchFill, PiCrownSimpleFill] as const;

export function ProjectRank({ votes, rank, hot, weekly }: {
  votes: number;
  rank?: number;
  hot?: boolean;
  weekly?: boolean;
}) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const tier = getProjectLevel(votes);
  const Icon = tierIcons[tier.level - 1];
  const previous = useRef(tier.level);
  const animation = useAnimationControls();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (tier.level > previous.current && !reducedMotion) {
      void animation.start({
        ...tierMotion[tier.level - 1],
        transition: { duration: .45 + tier.level * .07, ease: "easeOut" },
      });
    }
    previous.current = tier.level;
  }, [animation, reducedMotion, tier.level]);

  return (
    <div className={styles.tierRow} data-tier={tier.level}>
      <motion.span className={styles.tierEmblem} animate={animation} aria-hidden="true">
        <Icon size={19} />
      </motion.span>
      <span className={styles.tierIdentity} aria-live="polite">
        <span className={styles.tierName}>{t(tier.name)}</span>
        <small>{t("Level")} {formatNumber(tier.level)}</small>
      </span>
      <span className={styles.tierSteps} aria-hidden="true">
        {Array.from({ length: 5 }, (_, index) => <i key={index} data-active={index < tier.level || undefined} />)}
      </span>
      {rank !== undefined && <span className={styles.rank}>{t("Rank")} {weekly ? t("Weekly") : t("Overall")} <bdi>{formatNumber(rank)}</bdi></span>}
      {hot && <span className={styles.hot} title={t("Trending")}><PiFireFill size={18} aria-hidden /><span className={styles.visuallyHidden}>{t("Trending")}</span></span>}
    </div>
  );
}

export function LevelProgress({ votes }: { votes: number }) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const tier = getProjectLevel(votes);
  return (
    <div className={styles.progress} data-tier={tier.level}>
      <meter aria-label={t("Project level progress")} min={0} max={1} value={tier.progress} />
      <span>{tier.next ? t("{count} votes to level {level}", { count: formatNumber(tier.next.minimum - votes), level: formatNumber(tier.next.level) }) : t("Highest project level")}</span>
    </div>
  );
}
