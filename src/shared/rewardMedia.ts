/**
 * @fileoverview Canonical corporate reward photography paths and non-destructive
 * legacy image upgrade resolver for FOCUS Rewards.
 *
 * Uses plain URL strings (never ES-imported .jpg modules) so both Vite client
 * builds and Node/tsx server modules can import this file safely.
 */

export const CORPORATE_REWARD_IMAGES = {
  heroLanding: '/src/assets/images/landing_hero_corporate_focus_1796230423317.jpg',
  executiveAlignment: '/src/assets/images/landing_executive_alignment_1796386802059.jpg',
  fairRecognition: '/src/assets/images/landing_fair_recognition_1796386801838.jpg',
  galleryRecognition: '/src/assets/images/gallery_recognition_achievement_1796511733898.jpg',
  galleryPremiumRewards: '/src/assets/images/gallery_premium_rewards_1796511734560.jpg',
  giftCards: '/src/assets/images/reward_gift_cards_premium_1796230420414.jpg',
  financialIncentives: '/src/assets/images/benefit_financial_incentive_1796228554208.jpg',
  technologyAudioWatch: '/src/assets/images/reward_technology_audio_watch_1796230423666.jpg',
  technologyTabletWorkspace: '/src/assets/images/reward_tech_tablet_workspace_1796230427247.jpg',
  fineDining: '/src/assets/images/reward_fine_dining_experience_1796230423057.jpg',
  travelExperiences: '/src/assets/images/benefit_premium_experience_1796228556745.jpg',
  wellnessSpaFitness: '/src/assets/images/reward_wellness_spa_fitness_1796230424162.jpg',
  professionalDevelopment: '/src/assets/images/benefit_prof_development_1796228556571.jpg',
  timeFlexibility: '/src/assets/images/benefit_time_flexibility_1796228555709.jpg',
} as const;

/**
 * Maps legacy / outdated / gaming / school stock asset filenames to their
 * upgraded realistic corporate photography equivalents without mutating stored DB records.
 */
const LEGACY_IMAGE_UPGRADE_MAP: Record<string, string> = {
  '/src/assets/images/store_giftcard_voucher_1795648944788.jpg': CORPORATE_REWARD_IMAGES.giftCards,
  '/src/assets/images/store_headphones_focus_1795647459467.jpg': CORPORATE_REWARD_IMAGES.technologyAudioWatch,
  '/src/assets/images/store_wireless_earbuds_1795650202694.jpg': CORPORATE_REWARD_IMAGES.technologyAudioWatch,
  '/src/assets/images/store_gaming_gear_1795648946158.jpg': CORPORATE_REWARD_IMAGES.technologyAudioWatch,
  '/src/assets/images/store_ergonomic_lamp_1795647461038.jpg': CORPORATE_REWARD_IMAGES.technologyTabletWorkspace,
  '/src/assets/images/store_stationery_kit_1795647459794.jpg': CORPORATE_REWARD_IMAGES.technologyTabletWorkspace,
  '/src/assets/images/store_restaurant_voucher_1795650203680.jpg': CORPORATE_REWARD_IMAGES.fineDining,
  '/src/assets/images/store_espresso_voucher_1795647459822.jpg': CORPORATE_REWARD_IMAGES.fineDining,
  '/src/assets/images/store_wellness_kit_1795647460616.jpg': CORPORATE_REWARD_IMAGES.wellnessSpaFitness,
  '/src/assets/images/store_sports_leisure_1795648945414.jpg': CORPORATE_REWARD_IMAGES.wellnessSpaFitness,
  '/src/assets/images/store_football_experience_1795650203575.jpg': CORPORATE_REWARD_IMAGES.travelExperiences,
  '/src/assets/images/store_cinema_experience_1795648946121.jpg': CORPORATE_REWARD_IMAGES.travelExperiences,
  '/src/assets/images/store_school_privilege_1795650204744.jpg': CORPORATE_REWARD_IMAGES.timeFlexibility,
  '/src/assets/images/work_gold_executive_suite_1796058576158.jpg': CORPORATE_REWARD_IMAGES.technologyTabletWorkspace,
};

export const CORPORATE_CATEGORY_IMAGE_MAP: Record<string, string> = {
  'Gift Cards': CORPORATE_REWARD_IMAGES.giftCards,
  'Shopping Vouchers': CORPORATE_REWARD_IMAGES.giftCards,
  Vouchers: CORPORATE_REWARD_IMAGES.giftCards,
  Discounts: CORPORATE_REWARD_IMAGES.giftCards,
  'Financial Incentives': CORPORATE_REWARD_IMAGES.financialIncentives,
  'Food & Dining': CORPORATE_REWARD_IMAGES.fineDining,
  'Cafe & Dining': CORPORATE_REWARD_IMAGES.fineDining,
  'Food & Restaurants': CORPORATE_REWARD_IMAGES.fineDining,
  'Restaurants & Dining': CORPORATE_REWARD_IMAGES.fineDining,
  'Time & Flexibility': CORPORATE_REWARD_IMAGES.timeFlexibility,
  'School Privileges': CORPORATE_REWARD_IMAGES.timeFlexibility,
  'Exclusive School Rewards': CORPORATE_REWARD_IMAGES.timeFlexibility,
  'Wellness & Lifestyle': CORPORATE_REWARD_IMAGES.wellnessSpaFitness,
  Wellness: CORPORATE_REWARD_IMAGES.wellnessSpaFitness,
  Services: CORPORATE_REWARD_IMAGES.wellnessSpaFitness,
  'Sports & Leisure': CORPORATE_REWARD_IMAGES.wellnessSpaFitness,
  'Technology & Equipment': CORPORATE_REWARD_IMAGES.technologyAudioWatch,
  Technology: CORPORATE_REWARD_IMAGES.technologyAudioWatch,
  Hardware: CORPORATE_REWARD_IMAGES.technologyAudioWatch,
  'Tech Accessories': CORPORATE_REWARD_IMAGES.technologyAudioWatch,
  'Audio & Earbuds': CORPORATE_REWARD_IMAGES.technologyAudioWatch,
  'Gaming & Digital': CORPORATE_REWARD_IMAGES.technologyAudioWatch,
  Workspace: CORPORATE_REWARD_IMAGES.technologyTabletWorkspace,
  Products: CORPORATE_REWARD_IMAGES.technologyTabletWorkspace,
  'Professional Development': CORPORATE_REWARD_IMAGES.professionalDevelopment,
  'Study Perks': CORPORATE_REWARD_IMAGES.professionalDevelopment,
  'Premium Experiences': CORPORATE_REWARD_IMAGES.travelExperiences,
  Experiences: CORPORATE_REWARD_IMAGES.travelExperiences,
  'Experiences & Activities': CORPORATE_REWARD_IMAGES.travelExperiences,
  'Cinema & Entertainment': CORPORATE_REWARD_IMAGES.travelExperiences,
  'School Events': CORPORATE_REWARD_IMAGES.travelExperiences,
  'Sports & Football': CORPORATE_REWARD_IMAGES.travelExperiences,
  'Recognition & Team Benefits': CORPORATE_REWARD_IMAGES.giftCards,
  'Achievement Rewards': CORPORATE_REWARD_IMAGES.financialIncentives,
};

export function resolveCorporateRewardImageUrl(
  rawUrl: string | undefined,
  category?: string
): string {
  const trimmed = (rawUrl ?? '').trim();
  if (trimmed) {
    if (trimmed.startsWith('data:image/')) {
      return trimmed;
    }
    const upgraded = LEGACY_IMAGE_UPGRADE_MAP[trimmed];
    if (upgraded) {
      return upgraded;
    }
    return trimmed;
  }
  if (category && CORPORATE_CATEGORY_IMAGE_MAP[category]) {
    return CORPORATE_CATEGORY_IMAGE_MAP[category];
  }
  return CORPORATE_REWARD_IMAGES.giftCards;
}
