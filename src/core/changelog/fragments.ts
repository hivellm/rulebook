import { execFileSync } from 'child_process';
import {
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    statSync,
    unlinkSync,
    writeFileSync,
} from 'fs';
import { join } from 'path';

/**
 * Changelog fragments (issue #33): one file per change in
 * `<rulebookDir>/changes/<name>.md`, collected into `CHANGELOG.md` by
 * `rulebook changelog release`. Parallel branches each add their own file, so
 * they never edit the same lines of the shared changelog.
 *
 * ```
 * ---
 * type: fixed        # added | changed | deprecated | removed | fixed | security
 * breaking: false    # optional
 * ---
 * - **Short title.** What changed for the user.
 * ```
 *
 * Every side effect (file system, git) is injectable so the module is pure
 * under test.
 */

/** Keep a Changelog groups, in the order a release lists them. */
export const CHANGE_TYPES = [
    'added',
    'changed',
    'deprecated',
    'removed',
    'fixed',
    'security',
] as const;

export type ChangeType = (typeof CHANGE_TYPES)[number];

/** The `### <Title>` each change type is released under. */
export const CHANGE_TYPE_TITLES: Readonly<Record<ChangeType, string>> = {
    added: 'Added',
    changed: 'Changed',
    deprecated: 'Deprecated',
    removed: 'Removed',
    fixed: 'Fixed',
    security: 'Security',
};

/** Folder under the rulebook dir that holds the fragments. */
export const CHANGES_DIR_NAME = 'changes';

/** A file in the changes folder that explains the format; never a fragment. */
export const CHANGES_README = 'README.md';

const FRAGMENT_EXT = '.md';
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_DEFAULT_NAME_LENGTH = 60;
const FALLBACK_NAME = 'change';
const GIT_TIMEOUT_MS = 10_000;

export type ChangelogErrorCode =
    | 'invalid-fragment'
    | 'invalid-name'
    | 'invalid-type'
    | 'empty-message'
    | 'fragment-exists'
    | 'invalid-version'
    | 'invalid-date'
    | 'version-exists'
    | 'cleanup-failed';

/** Every failure of the changelog commands; `files` names the files at fault. */
export class ChangelogError extends Error {
    constructor(
        message: string,
        readonly code: ChangelogErrorCode,
        readonly files: readonly string[] = []
    ) {
        super(message);
        this.name = 'ChangelogError';
    }
}

/** A parsed, valid fragment. */
export interface ChangeFragment {
    /** File name without `.md`. */
    name: string;
    /** Absolute path of the fragment file. */
    file: string;
    type: ChangeType;
    breaking: boolean;
    /** Markdown inserted verbatim under its group (trimmed, LF line endings). */
    body: string;
}

/** The file-system calls the changelog module makes; synchronous node `fs` by default. */
export interface ChangelogFs {
    exists(path: string): boolean;
    isFile(path: string): boolean;
    readFile(path: string): string;
    writeFile(path: string, content: string): void;
    readdir(path: string): string[];
    mkdir(path: string): void;
    unlink(path: string): void;
}

/** `ChangelogFs` over node's synchronous `fs`. */
export const nodeChangelogFs: ChangelogFs = {
    exists: (path) => existsSync(path),
    isFile: (path) => statSync(path).isFile(),
    readFile: (path) => readFileSync(path, 'utf-8'),
    writeFile: (path, content) => writeFileSync(path, content, 'utf-8'),
    readdir: (path) => readdirSync(path),
    mkdir: (path) => void mkdirSync(path, { recursive: true }),
    unlink: (path) => unlinkSync(path),
};

/** Runs git with `args` in the project and returns stdout; throws when git fails. */
export type ChangelogGit = (args: string[]) => string;

/** The real git, run in `projectRoot`. */
export function createChangelogGit(projectRoot: string): ChangelogGit {
    return (args) =>
        execFileSync('git', args, {
            cwd: projectRoot,
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: GIT_TIMEOUT_MS,
        });
}

/** `<projectRoot>/<rulebookDir>/changes`. */
export function changesDir(projectRoot: string, rulebookDir: string): string {
    return join(projectRoot, rulebookDir, CHANGES_DIR_NAME);
}

/** True when `value` is one of {@link CHANGE_TYPES}. */
export function isChangeType(value: string): value is ChangeType {
    return (CHANGE_TYPES as readonly string[]).includes(value);
}

/**
 * Check a fragment name. Names are kebab-case (lowercase letters, digits,
 * single hyphens), so a name can never carry a path separator, `..`, a drive
 * or an absolute path — the fragment always lands inside the changes folder.
 * `readme` is refused because `README.md` is the folder's guide, not a change.
 */
export function validateFragmentName(name: string): { valid: boolean; error?: string } {
    if (!NAME_PATTERN.test(name)) {
        return {
            valid: false,
            error: `Fragment name "${name}" must be kebab-case: lowercase letters, digits and single hyphens (e.g. fix-login-timeout)`,
        };
    }
    if (name === 'readme') {
        return { valid: false, error: 'Fragment name "readme" is reserved for README.md' };
    }
    return { valid: true };
}

/** A git branch name as a fragment name: `feat/changelog-fragments` → `feat-changelog-fragments`. */
export function slugifyBranch(branch: string): string {
    const slug = branch
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, MAX_DEFAULT_NAME_LENGTH)
        .replace(/^-+|-+$/g, '');
    return slug && validateFragmentName(slug).valid ? slug : FALLBACK_NAME;
}

/** The current branch, or null outside git, on a detached HEAD, or when git fails. */
export function currentBranch(git: ChangelogGit | null): string | null {
    if (!git) return null;
    try {
        const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']).trim();
        return branch && branch !== 'HEAD' ? branch : null;
    } catch {
        return null;
    }
}

/**
 * The name `add` uses when none is given: the current branch slugified
 * (`change` without one), with `-2`, `-3`, … appended until no fragment of
 * that name exists.
 */
export function defaultFragmentName(
    dir: string,
    git: ChangelogGit | null,
    fs: ChangelogFs
): string {
    const branch = currentBranch(git);
    const base = branch ? slugifyBranch(branch) : FALLBACK_NAME;
    let name = base;
    for (let n = 2; fs.exists(join(dir, name + FRAGMENT_EXT)); n++) name = `${base}-${n}`;
    return name;
}

/** Normalize line endings to LF. */
export function toLf(text: string): string {
    return text.replace(/\r\n?/g, '\n');
}

/** Strip a trailing `# comment` and surrounding whitespace from a front-matter value. */
function frontMatterValue(raw: string): string {
    return raw.replace(/\s+#.*$/, '').trim();
}

function invalidFragment(file: string, why: string): never {
    throw new ChangelogError(`${file}: ${why}`, 'invalid-fragment', [file]);
}

/**
 * Parse one fragment. Throws `ChangelogError('invalid-fragment')` naming the
 * file when the front matter is missing or unclosed, `type` is missing or not
 * a known type, `breaking` is not `true`/`false`, a key is unknown (a typo
 * such as `breakng` must not pass silently), or the body is empty.
 */
export function parseFragment(text: string, file: string, name: string): ChangeFragment {
    const lines = toLf(text)
        .replace(/^\uFEFF/, '')
        .split('\n');
    if (lines[0].trim() !== '---') {
        invalidFragment(file, 'must start with a "---" front matter block');
    }
    const close = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
    if (close === -1) invalidFragment(file, 'front matter is not closed with "---"');

    let type: ChangeType | undefined;
    let breaking = false;
    for (const line of lines.slice(1, close)) {
        if (!line.trim() || line.trim().startsWith('#')) continue;
        const match = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
        if (!match) invalidFragment(file, `unreadable front matter line "${line.trim()}"`);
        const [, key, raw] = match;
        const value = frontMatterValue(raw);
        if (key === 'type') {
            const lower = value.toLowerCase();
            if (!isChangeType(lower)) {
                invalidFragment(file, `type "${value}" is not one of ${CHANGE_TYPES.join(', ')}`);
            }
            type = lower;
        } else if (key === 'breaking') {
            if (value !== 'true' && value !== 'false') {
                invalidFragment(file, `breaking must be true or false, got "${value}"`);
            }
            breaking = value === 'true';
        } else {
            invalidFragment(file, `unknown front matter key "${key}" (allowed: type, breaking)`);
        }
    }
    if (!type) invalidFragment(file, `front matter needs a type (${CHANGE_TYPES.join(', ')})`);
    const body = lines
        .slice(close + 1)
        .join('\n')
        .trim();
    if (!body) invalidFragment(file, 'has no text after the front matter');
    return { name, file, type, breaking, body };
}

/**
 * The fragment files in `dir`, sorted by file name (plain code-unit order, so
 * every machine collects them in the same order). Only `*.md` files count;
 * `README.md` and anything else are ignored. A missing folder has none.
 */
export function listFragmentFiles(dir: string, fs: ChangelogFs = nodeChangelogFs): string[] {
    if (!fs.exists(dir)) return [];
    return fs
        .readdir(dir)
        .filter(
            (entry) =>
                entry.endsWith(FRAGMENT_EXT) &&
                entry.toLowerCase() !== CHANGES_README.toLowerCase() &&
                fs.isFile(join(dir, entry))
        )
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Read and validate every fragment in `dir`. All invalid files are reported
 * in one `ChangelogError('invalid-fragment')` so they can be fixed at once.
 */
export function readFragments(dir: string, fs: ChangelogFs = nodeChangelogFs): ChangeFragment[] {
    const fragments: ChangeFragment[] = [];
    const problems: ChangelogError[] = [];
    for (const entry of listFragmentFiles(dir, fs)) {
        const file = join(dir, entry);
        try {
            fragments.push(
                parseFragment(fs.readFile(file), file, entry.slice(0, -FRAGMENT_EXT.length))
            );
        } catch (err) {
            if (!(err instanceof ChangelogError)) throw err;
            problems.push(err);
        }
    }
    if (problems.length > 0) {
        throw new ChangelogError(
            `Invalid changelog fragment${problems.length > 1 ? 's' : ''}:\n` +
                problems.map((p) => `  - ${p.message}`).join('\n'),
            'invalid-fragment',
            problems.flatMap((p) => p.files)
        );
    }
    return fragments;
}

const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;

/** True when `text` starts with a markdown list item. */
export function startsWithListItem(text: string): boolean {
    return LIST_ITEM.test(text);
}

/** Render a fragment file. */
export function renderFragment(type: ChangeType, breaking: boolean, body: string): string {
    return ['---', `type: ${type}`, ...(breaking ? ['breaking: true'] : []), '---', body, ''].join(
        '\n'
    );
}

export interface AddFragmentOptions {
    type: string;
    /** Kebab-case name; defaults to the current branch slugified. */
    name?: string;
    breaking?: boolean;
    /** Markdown body. A single paragraph that is not a list item becomes one bullet. */
    message: string;
}

export interface AddFragmentDeps {
    fs?: ChangelogFs;
    /** git for the default name; null = not a git repository. */
    git?: ChangelogGit | null;
}

/**
 * Write a new fragment to `<projectRoot>/<rulebookDir>/changes/<name>.md` and
 * return its path. Refuses an unknown type, an empty message, an invalid name
 * and a name that is already taken (an explicit name is never renamed).
 */
export function addFragment(
    projectRoot: string,
    rulebookDir: string,
    options: AddFragmentOptions,
    deps: AddFragmentDeps = {}
): string {
    const fs = deps.fs ?? nodeChangelogFs;
    const type = options.type.trim().toLowerCase();
    if (!isChangeType(type)) {
        throw new ChangelogError(
            `Unknown change type "${options.type}" (use one of ${CHANGE_TYPES.join(', ')})`,
            'invalid-type'
        );
    }
    let body = toLf(options.message).trim();
    if (!body) throw new ChangelogError('The change message is empty', 'empty-message');
    if (!startsWithListItem(body) && !/\n\s*\n/.test(body)) body = `- ${body}`;

    const dir = changesDir(projectRoot, rulebookDir);
    let name: string;
    if (options.name !== undefined) {
        name = options.name.trim();
        const check = validateFragmentName(name);
        if (!check.valid) throw new ChangelogError(check.error ?? 'Invalid name', 'invalid-name');
    } else {
        const git = deps.git === undefined ? createChangelogGit(projectRoot) : deps.git;
        name = defaultFragmentName(dir, git, fs);
    }
    const file = join(dir, name + FRAGMENT_EXT);
    if (fs.exists(file)) {
        throw new ChangelogError(
            `A fragment named "${name}" already exists (${file}); pick another --name`,
            'fragment-exists',
            [file]
        );
    }
    fs.mkdir(dir);
    fs.writeFile(file, renderFragment(type, options.breaking === true, body));
    return file;
}
