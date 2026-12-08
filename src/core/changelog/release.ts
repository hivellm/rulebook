import { join } from 'path';
import {
    CHANGE_TYPES,
    CHANGE_TYPE_TITLES,
    ChangelogError,
    changesDir,
    nodeChangelogFs,
    readFragments,
    startsWithListItem,
    toLf,
    type ChangeFragment,
    type ChangelogFs,
} from './fragments.js';

/**
 * Collect changelog fragments into `CHANGELOG.md` (issue #33).
 *
 * A release builds `## [<version>] - <date>` with the Keep a Changelog groups
 * in order (Added, Changed, Deprecated, Removed, Fixed, Security). A top
 * `## [Unreleased]` section (its heading may carry a suffix) is folded into
 * the new section and its heading replaced; otherwise the section goes before
 * the first `## [` heading. Fragments are deleted only after the file is
 * written. The package version is not touched.
 */

export const CHANGELOG_FILE = 'CHANGELOG.md';

/** Header of a CHANGELOG.md created by the first release. */
export const CHANGELOG_HEADER = [
    '# Changelog',
    '',
    'All notable changes to this project will be documented in this file.',
    '',
    'The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),',
    'and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).',
].join('\n');

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FENCE = /^\s*(```|~~~)/;
const UNRELEASED_HEADING = /^## \[unreleased\]/i;
const BREAKING_MARK = '**BREAKING:**';

export interface ChangelogDeps {
    fs?: ChangelogFs;
    /** Clock for the default release date (local calendar day). */
    now?: () => Date;
}

export interface ChangelogPlanOptions {
    /** Version of the new section; without one the heading is `## [Unreleased]`. */
    version?: string;
    /** `YYYY-MM-DD`; defaults to today. Ignored without a version. */
    date?: string;
}

/** What a release would write. */
export interface ChangelogPlan {
    changelogPath: string;
    /** Fragments the release consumes, in collection order. */
    fragments: ChangeFragment[];
    /** The new section, heading included (LF line endings, no trailing newline). */
    section: string;
    /** The whole new CHANGELOG.md, in the file's own line endings. */
    content: string;
    /** True when an existing `## [Unreleased]` section was folded in. */
    mergedUnreleased: boolean;
}

export type ReleaseResult =
    | { status: 'nothing'; changelogPath: string }
    | {
          status: 'released' | 'dry-run';
          changelogPath: string;
          section: string;
          /** Fragment files deleted (or, on a dry run, that would be). */
          consumed: string[];
          mergedUnreleased: boolean;
      };

/** Throw `invalid-version` unless `version` is a semantic version (`7.7.0`, `1.0.0-rc.1`). */
export function validateVersion(version: string): void {
    if (!SEMVER.test(version)) {
        throw new ChangelogError(
            `Version "${version}" is not a semantic version (e.g. 1.4.0 or 2.0.0-rc.1)`,
            'invalid-version'
        );
    }
}

/** Throw `invalid-date` unless `date` is a real calendar day written `YYYY-MM-DD`. */
export function validateDate(date: string): void {
    const match = ISO_DATE.exec(date);
    const [y, m, d] = match ? match.slice(1).map(Number) : [0, 0, 0];
    const parsed = new Date(Date.UTC(y, m - 1, d));
    if (
        !match ||
        parsed.getUTCFullYear() !== y ||
        parsed.getUTCMonth() !== m - 1 ||
        parsed.getUTCDate() !== d
    ) {
        throw new ChangelogError(`Date "${date}" is not a valid YYYY-MM-DD date`, 'invalid-date');
    }
}

/** `date` as the local calendar day, `YYYY-MM-DD`. */
export function formatLocalDate(date: Date): string {
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Indexes of lines starting with `prefix`, skipping fenced code blocks. */
function headingIndexes(lines: string[], prefix: string): number[] {
    const found: number[] = [];
    let inFence = false;
    lines.forEach((line, i) => {
        if (FENCE.test(line)) inFence = !inFence;
        else if (!inFence && line.startsWith(prefix)) found.push(i);
    });
    return found;
}

function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** An Unreleased body split into free text and `### Group` blocks (duplicate groups merged). */
interface UnreleasedBody {
    preamble: string;
    groups: Map<string, { title: string; body: string }>;
}

function parseUnreleasedBody(lines: string[]): UnreleasedBody {
    const groups = new Map<string, { title: string; body: string }>();
    const starts = headingIndexes(lines, '### ');
    const preamble = lines
        .slice(0, starts[0] ?? lines.length)
        .join('\n')
        .trim();
    starts.forEach((start, n) => {
        const title = lines[start].slice(4).trim();
        const body = lines
            .slice(start + 1, starts[n + 1] ?? lines.length)
            .join('\n')
            .trim();
        const key = title.toLowerCase();
        const previous = groups.get(key);
        if (previous) {
            previous.body = [previous.body, body].filter(Boolean).join('\n\n');
        } else {
            groups.set(key, { title, body });
        }
    });
    return { preamble, groups };
}

/** Prefix the first line with `**BREAKING:**` unless it already says BREAKING. */
function markBreaking(body: string): string {
    const [first, ...rest] = body.split('\n');
    if (first.includes('BREAKING')) return body;
    const item = /^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/.exec(first);
    const marked = item ? `${item[1]}${BREAKING_MARK} ${item[2]}` : `${BREAKING_MARK} ${first}`;
    return [marked, ...rest].join('\n');
}

/** A single list with no blank lines: consecutive ones join without a blank line. */
function isTightList(entry: string): boolean {
    return startsWithListItem(entry) && !/\n\s*\n/.test(entry);
}

function joinEntries(entries: string[]): string {
    return entries.reduce((out, entry, i) =>
        i === 0
            ? entry
            : out + (isTightList(entries[i - 1]) && isTightList(entry) ? '\n' : '\n\n') + entry
    );
}

/**
 * The new section. Within each group: breaking fragments first, then the
 * group's existing Unreleased text, then the other fragments — fragments in
 * file-name order. Groups the Unreleased section had beyond the six standard
 * ones keep their title and follow the standard groups.
 */
function renderSection(
    heading: string,
    fragments: ChangeFragment[],
    unreleased: UnreleasedBody
): string {
    const blocks: string[] = [heading];
    if (unreleased.preamble) blocks.push(unreleased.preamble);
    const known = new Set<string>();
    for (const type of CHANGE_TYPES) {
        const title = CHANGE_TYPE_TITLES[type];
        known.add(title.toLowerCase());
        const ofType = fragments.filter((f) => f.type === type);
        const existing = unreleased.groups.get(title.toLowerCase())?.body;
        const entries = [
            ...ofType.filter((f) => f.breaking).map((f) => markBreaking(f.body)),
            ...(existing ? [existing] : []),
            ...ofType.filter((f) => !f.breaking).map((f) => f.body),
        ];
        if (entries.length > 0) blocks.push(`### ${title}`, joinEntries(entries));
    }
    for (const [key, group] of unreleased.groups) {
        if (!known.has(key) && group.body) blocks.push(`### ${group.title}`, group.body);
    }
    return blocks.join('\n\n');
}

/** `before`, the section and `after`, one blank line between non-empty parts, one trailing newline. */
function joinParts(before: string[], section: string, after: string[]): string {
    return (
        [before.join('\n').trimEnd(), section, after.join('\n').trim()]
            .filter((part) => part !== '')
            .join('\n\n') + '\n'
    );
}

/**
 * Work out what a release (or a preview, without a version) would write.
 * Validates the version and date, then every fragment (all problems in one
 * error). Returns null when there is nothing to release: no fragments and no
 * non-empty `## [Unreleased]` section. Throws `version-exists` when
 * `## [<version>]` is already in the file.
 */
export function planChangelog(
    projectRoot: string,
    rulebookDir: string,
    options: ChangelogPlanOptions = {},
    deps: ChangelogDeps = {}
): ChangelogPlan | null {
    const fs = deps.fs ?? nodeChangelogFs;
    const { version } = options;
    let heading = '## [Unreleased]';
    if (version !== undefined) {
        validateVersion(version);
        const date = options.date ?? formatLocalDate((deps.now ?? (() => new Date()))());
        validateDate(date);
        heading = `## [${version}] - ${date}`;
    }

    const fragments = readFragments(changesDir(projectRoot, rulebookDir), fs);
    const changelogPath = join(projectRoot, CHANGELOG_FILE);
    const exists = fs.exists(changelogPath);
    const raw = exists ? fs.readFile(changelogPath) : '';
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const lines = toLf(raw).split('\n');

    const h2 = headingIndexes(lines, '## ');
    const firstVersion = h2.find((i) => lines[i].startsWith('## ['));
    const unreleasedAt =
        firstVersion !== undefined && UNRELEASED_HEADING.test(lines[firstVersion])
            ? firstVersion
            : undefined;
    const unreleasedEnd =
        unreleasedAt === undefined ? -1 : (h2.find((i) => i > unreleasedAt) ?? lines.length);
    const unreleased = parseUnreleasedBody(
        unreleasedAt === undefined ? [] : lines.slice(unreleasedAt + 1, unreleasedEnd)
    );
    const hasUnreleasedText =
        unreleased.preamble !== '' || [...unreleased.groups.values()].some((g) => g.body !== '');
    if (fragments.length === 0 && !hasUnreleasedText) return null;

    if (version !== undefined) {
        const taken = new RegExp(`^## \\[${escapeRegExp(version)}\\]`);
        if (h2.some((i) => taken.test(lines[i]))) {
            throw new ChangelogError(
                `${CHANGELOG_FILE} already has a [${version}] section; pick a new version`,
                'version-exists',
                [changelogPath]
            );
        }
    }

    const section = renderSection(heading, fragments, unreleased);
    let next: string;
    if (!raw.trim()) {
        next = `${CHANGELOG_HEADER}\n\n${section}\n`;
    } else if (unreleasedAt !== undefined) {
        next = joinParts(lines.slice(0, unreleasedAt), section, lines.slice(unreleasedEnd));
    } else if (firstVersion !== undefined) {
        next = joinParts(lines.slice(0, firstVersion), section, lines.slice(firstVersion));
    } else {
        next = joinParts(lines, section, []);
    }

    return {
        changelogPath,
        fragments,
        section,
        content: next.replace(/\n/g, eol),
        mergedUnreleased: unreleasedAt !== undefined,
    };
}

/**
 * Release `version`: write the planned section into CHANGELOG.md, then delete
 * the consumed fragments. Nothing is written when validation fails, and
 * fragments are deleted only after the write succeeded; a fragment that
 * cannot be deleted is reported (`cleanup-failed`) so it is not released
 * twice. `dryRun` returns the plan without touching any file. The package
 * version is never changed.
 */
export function releaseChangelog(
    projectRoot: string,
    rulebookDir: string,
    options: { version: string; date?: string; dryRun?: boolean },
    deps: ChangelogDeps = {}
): ReleaseResult {
    const fs = deps.fs ?? nodeChangelogFs;
    const plan = planChangelog(
        projectRoot,
        rulebookDir,
        { version: options.version, date: options.date },
        deps
    );
    if (!plan) return { status: 'nothing', changelogPath: join(projectRoot, CHANGELOG_FILE) };
    const consumed = plan.fragments.map((f) => f.file);
    const result = {
        changelogPath: plan.changelogPath,
        section: plan.section,
        consumed,
        mergedUnreleased: plan.mergedUnreleased,
    };
    if (options.dryRun) return { status: 'dry-run', ...result };

    fs.writeFile(plan.changelogPath, plan.content);
    const left: string[] = [];
    for (const file of consumed) {
        try {
            fs.unlink(file);
        } catch {
            left.push(file);
        }
    }
    if (left.length > 0) {
        throw new ChangelogError(
            `${CHANGELOG_FILE} now has [${options.version}], but these fragments could not be deleted; ` +
                `delete them by hand so they are not released twice:\n` +
                left.map((file) => `  - ${file}`).join('\n'),
            'cleanup-failed',
            left
        );
    }
    return { status: 'released', ...result };
}
