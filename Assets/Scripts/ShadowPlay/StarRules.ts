/**
 * StarRules: how quickly each page must be solved for its stars. Change the numbers here.
 *
 * A page's time runs from its quickest possible solve (`quickest`) to its fail time (`failTime`), in seconds of play:
 * the 3-2-1 and the RETRY waits don't count, but every try on that visit to the page does.
 *  - 3 stars: solved within the first `threeStars` of that time (0.25 = 25%).
 *  - 1 star: solved within the last `oneStar` of it (0.2 = 20%), or later.
 *  - 2 stars: anything between.
 */
interface StarRule {
  quickest: number
  failTime: number
  /** Leave out to use the default. */
  threeStars?: number
  oneStar?: number
}

/** For every page that doesn't set its own. */
const DEFAULT = {threeStars: 0.25, oneStar: 0.2}

const PAGES: {[levelId: string]: StarRule} = {
  bridge: {quickest: 0, failTime: 30}, // the truck's time runs out at 30 s
  cat: {quickest: 4, failTime: 15}, // 4 s dry is the least it can take
  balloon: {quickest: 8, failTime: 14}, // the last of the three parcels sets off at 6 s and is gone by about 14 s
  rock: {quickest: 3, failTime: 15}, // 3 s of holding is the least it can take
  bird: {quickest: 10, failTime: 30} // the bird always takes 10 s to cross: being caught is what costs time
}

/** 1 to 3 stars for solving a page in `seconds`. */
export function starsFor(levelId: string, seconds: number): number {
  const rule = PAGES[levelId]
  if (!rule) return 3
  const three = rule.threeStars === undefined ? DEFAULT.threeStars : rule.threeStars
  const one = rule.oneStar === undefined ? DEFAULT.oneStar : rule.oneStar
  const share = (seconds - rule.quickest) / Math.max(0.001, rule.failTime - rule.quickest)
  return share <= three ? 3 : share >= 1 - one ? 1 : 2
}
