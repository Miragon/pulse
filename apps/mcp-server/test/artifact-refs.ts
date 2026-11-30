/**
 * The refs the pulse-artifact skill may reach this repository's content and the Pulse libraries
 * by: the release's tag `v<version>`, the one the marketplace installs the plugin from, and for a
 * page without a build the version Claude picks, written `<version>` (artifact-plugin.test.ts
 * holds the skill to them, artifact-build-free.test.ts the rule that picks that version).
 */

/** The characters that end a ref in a link: a path's `/`, a blank, an anchor, a query, a quote. */
const REF = String.raw`([^\s/)#?"'\x60<>]*)`
/** This repository in a URL, never a longer name (`Miragon/pulse-starter`). */
const REPOSITORY = String.raw`miragon\/pulse(?:\.git)?(?![\w.-])`

/**
 * The version a page without a build loads the Pulse libraries at, as the skill writes it: the
 * newest one both published at least 14 days ago, which Claude looks up when it builds the page.
 */
export const PICKED = "<version>"

/**
 * A ref of a GitHub link: the picked version's tag `v<version>` where the link names the README of
 * pulse-ui or widget-shell, whose code the page loads at that version, else any ref.
 */
const GITHUB_REF = String.raw`(v${PICKED}(?=\/packages\/core\/(?:ui|widget-shell)(?:\/README\.md)?(?:[\s#)"'\x60]|$))|[^\s/)#?"'\x60<>]*)`

/**
 * Where `text` reaches this repository's content by another ref than the release `v<version>`,
 * one entry each: a GitHub link (tree, blob, raw), a raw.githubusercontent.com or jsDelivr link at
 * another ref or at none, and a `git clone` of the repository without `--branch v<version>`; but
 * for a GitHub link to pulse-ui's or widget-shell's README at `v<version>`, the picked version a
 * page without a build loads; and where it loads a Pulse library from a CDN (jsDelivr's or
 * unpkg's npm path) at another version than `<version>`: `latest`, a range, none or a number, this
 * release's included, which Claude's artifact tool refuses for the two weeks after it ships.
 */
export function unpinnedRefs(text: string, version: string): string[] {
  const tag = `v${version}`
  const links: readonly (readonly [RegExp, readonly string[]])[] = [
    [
      new RegExp(String.raw`github\.com\/miragon\/pulse\/(?:tree|blob|raw)\/${GITHUB_REF}`, "gi"),
      [tag, `v${PICKED}`],
    ],
    [
      new RegExp(
        String.raw`raw\.githubusercontent\.com\/miragon\/pulse\/(?:refs\/tags\/)?${REF}`,
        "gi",
      ),
      [tag],
    ],
    [new RegExp(String.raw`jsdelivr\.net\/gh\/${REPOSITORY}(?:@${REF})?`, "gi"), [tag]],
    [
      new RegExp(
        String.raw`(?:jsdelivr\.net\/npm|unpkg\.com)\/@miragon\/pulse-[\w-]+(?:@([^\s/)#?"'\x60]*))?`,
        "gi",
      ),
      [PICKED],
    ],
  ]
  const found = links.flatMap(([link, refs]) =>
    [...text.matchAll(link)]
      .filter((match) => !refs.includes(match[1] ?? ""))
      .map((match) => match[0]),
  )
  const pinned = (words: readonly string[]) =>
    words.some((word, i) => (word === "--branch" || word === "-b") && words[i + 1] === tag) ||
    words.includes(`--branch=${tag}`)
  const clones = [...text.matchAll(/git clone\b[^\n]*/g)]
    .map((match) => match[0])
    .filter((line) => new RegExp(`github\\.com[/:]${REPOSITORY}`, "i").test(line))
    .filter((line) => !pinned(line.split(/\s+/)))
  return [...found, ...clones]
}
