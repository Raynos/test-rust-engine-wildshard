// Every quest-side XP / gold number comes from here, so the whole game retunes in one place.
// The budget itself is the RPG layer's (src/rpg/stats.ts); this file only decides how the quest
// content spends it.

import { QUEST_XP as RPG_XP, QUEST_GOLD as RPG_GOLD, sideQuestXp, bountyXp, happeningXp, discoveryXp, collectibleXp } from '../rpg/stats.ts';

export const QUEST_XP = {
  /** Share of a main chapter's XP paid out across its steps; the rest pays on chapter completion. */
  mainStepShare: 0.35,
  /** Found quests (a note on a body...) pay this fraction of a side quest. */
  foundMult: 0.6,
  /** Repeatable bounties pay this fraction of an elite bounty. */
  repeatMult: 0.6,
  /** Optional objectives / bonuses, as a fraction of a side quest. */
  optionalMult: 0.25,
  /** Tablets are worth more than shards. */
  tabletMult: 2,
  cacheMult: [0, 1, 1.6, 2.4] as const,
  /** Collection milestones, as a fraction of a side quest at the milestone's level. */
  milestoneMult: 1.5,
} as const;

const chapterXp = (chapter: number): number => RPG_XP.main[chapter] ?? 0;

/** XP for one step of main chapter `chapter` that has `steps` steps. */
export function mainStepXp(chapter: number, steps: number): number {
  return Math.round((chapterXp(chapter) * QUEST_XP.mainStepShare) / Math.max(1, steps));
}

const LEGACY_MAIN_XP = [0, 180, 250, 900, 3400, 5000, 7400, 6000, 6800, 10000, 13000];

/** Honor the current values for main milestones earned before the campaign retune. */
export function migratedMainXp(chapter: number, completedSteps: number, totalSteps: number, done: boolean): number {
  const previous = LEGACY_MAIN_XP[chapter] ?? 0;
  const previousSteps = chapter === 2 ? totalSteps - 1 : totalSteps;
  const oldStep = Math.round(previous * QUEST_XP.mainStepShare / Math.max(1, previousSteps));
  const stepDelta = completedSteps * (mainStepXp(chapter, totalSteps) - oldStep);
  const endDelta = done ? mainChapterXp(chapter) - Math.round(previous * (1 - QUEST_XP.mainStepShare)) : 0;
  return Math.max(0, stepDelta + endDelta);
}

/** XP paid when main chapter `chapter` completes. */
export function mainChapterXp(chapter: number): number {
  return Math.round(chapterXp(chapter) * (1 - QUEST_XP.mainStepShare));
}

export function mainChapterGold(chapter: number): number {
  return RPG_GOLD.main[chapter] ?? 0;
}

export const sideXp = (level: number): number => sideQuestXp(level);
export const foundXp = (level: number): number => Math.round(sideQuestXp(level) * QUEST_XP.foundMult);
export const optionalXp = (level: number): number => Math.round(sideQuestXp(level) * QUEST_XP.optionalMult);
export const sideGold = (level: number): number => RPG_GOLD.side(level);

export const eliteBountyXp = (level: number): number => bountyXp(level);
export const repeatBountyXp = (level: number): number => Math.round(bountyXp(level) * QUEST_XP.repeatMult);
export const bountyGold = (level: number, repeat = false): number =>
  Math.round(RPG_GOLD.bounty(level) * (repeat ? QUEST_XP.repeatMult : 1));

export const happenXp = (level: number): number => happeningXp(level);
export const happenGold = (level: number): number => RPG_GOLD.happening(level);

export const shardXp = (level: number): number => collectibleXp(level);
export const tabletXp = (level: number): number => Math.round(collectibleXp(level) * QUEST_XP.tabletMult);
export const vistaXp = (level: number): number => discoveryXp(level, true);
export const cacheXp = (tier: 1 | 2 | 3, level: number): number => Math.round(collectibleXp(level) * QUEST_XP.cacheMult[tier]);
export const milestoneXp = (level: number): number => Math.round(sideQuestXp(level) * QUEST_XP.milestoneMult);
