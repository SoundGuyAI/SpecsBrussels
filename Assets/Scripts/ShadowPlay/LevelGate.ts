/**
 * LevelGate: the one rule for whether a Shadow Play level is on. A level runs only while the pop-up book is open
 * on its page, so at most one level (one page) can ever be showing.
 *
 * - No book linked: the level is OFF (and says so once in the log). It is never "on everywhere".
 * - Test Without Book: an explicit, off-by-default switch for checking a level on its own; it logs a warning
 *   when used, because it lets that level run on every page.
 * - Two levels claiming the same page is reported once.
 */
import {PopUpBookMain} from "../../PopUpBook/Scripts/PopUpBookMain"

const pageOwners: {[page: number]: string} = {}
const warned: {[key: string]: boolean} = {}

function warnOnce(key: string, message: string): void {
  if (warned[key]) return
  warned[key] = true
  print("[LevelGate] WARNING: " + message)
}

/** Call once per level at start: records which level owns which page and reports a clash. */
export function claimPage(levelName: string, page: number): void {
  const owner = pageOwners[page]
  if (owner !== undefined && owner !== levelName) {
    warnOnce(
      "clash" + page,
      levelName + " and " + owner + " are both set to page " + page + ": only one level may own a page."
    )
    return
  }
  pageOwners[page] = levelName
}

/** True only while the book is open on `page` (or the level is explicitly in Test Without Book mode). */
export function isLevelOn(
  levelName: string,
  popUpBook: PopUpBookMain | null | undefined,
  page: number,
  testWithoutBook: boolean
): boolean {
  claimPage(levelName, page)
  if (testWithoutBook) {
    warnOnce("test" + levelName, levelName + " is in Test Without Book mode: it runs on every page. Turn it off.")
    return true
  }
  if (!popUpBook) {
    warnOnce("nobook" + levelName, levelName + " has no Pop Up Book linked, so it stays off. Link the book.")
    return false
  }
  return popUpBook.getSpreadIndex() === page
}
