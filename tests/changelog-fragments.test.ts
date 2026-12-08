import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
    ChangelogError,
    addFragment,
    listFragmentFiles,
    nodeChangelogFs,
    parseFragment,
    readFragments,
    slugifyBranch,
    validateFragmentName,
    type ChangelogFs,
    type ChangelogGit,
} from '../src/core/changelog/fragments.js';
import {
    CHANGELOG_HEADER,
    planChangelog,
    releaseChangelog,
    validateDate,
} from '../src/core/changelog/release.js';
import {
    changelogAddCommand,
    changelogPreviewCommand,
    changelogReleaseCommand,
} from '../src/cli/commands/changelog.js';
import { fixtureDir, removeFixturesRootIfEmpty } from './helpers/fixtures-run.js';

let root: string;
let changes: string;
const changelogPath = (): string => join(root, 'CHANGELOG.md');
const NOW = (): Date => new Date(2026, 11, 8, 12, 0, 0);

function fragment(name: string, type: string, body: string, breaking?: boolean): void {
    mkdirSync(changes, { recursive: true });
    writeFileSync(
        join(changes, `${name}.md`),
        ['---', `type: ${type}`, ...(breaking ? ['breaking: true'] : []), '---', body, ''].join(
            '\n'
        )
    );
}

function changelog(text: string): void {
    writeFileSync(changelogPath(), text);
}

const readChangelog = (): string => readFileSync(changelogPath(), 'utf-8');

/** git stub answering `rev-parse --abbrev-ref HEAD` with `branch`. */
const gitOn =
    (branch: string): ChangelogGit =>
    (args) => {
        expect(args).toEqual(['rev-parse', '--abbrev-ref', 'HEAD']);
        return `${branch}\n`;
    };

beforeEach(() => {
    root = fixtureDir('changelog');
    changes = join(root, '.rulebook', 'changes');
});

afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    removeFixturesRootIfEmpty();
});

describe('fragment format', () => {
    it('parses type, breaking, comments and the body', () => {
        const f = parseFragment(
            '---\r\ntype: Fixed   # one of the six\r\nbreaking: true\r\n---\r\n\r\n- **Title.** Body.\r\n',
            '/x/fix-a.md',
            'fix-a'
        );
        expect(f).toEqual({
            name: 'fix-a',
            file: '/x/fix-a.md',
            type: 'fixed',
            breaking: true,
            body: '- **Title.** Body.',
        });
    });

    it.each([
        ['no front matter', '- entry\n', 'must start with'],
        ['unclosed front matter', '---\ntype: added\n- entry\n', 'not closed'],
        ['missing type', '---\nbreaking: true\n---\n- entry\n', 'needs a type'],
        ['unknown type', '---\ntype: improved\n---\n- entry\n', 'type "improved" is not one of'],
        ['bad breaking', '---\ntype: added\nbreaking: yes\n---\n- entry\n', 'breaking must be'],
        ['unknown key', '---\ntype: added\nbreakng: true\n---\n- entry\n', 'unknown front matter'],
        ['empty body', '---\ntype: added\n---\n\n', 'no text after'],
    ])('rejects %s, naming the file', (_label, text, why) => {
        let error: unknown;
        try {
            parseFragment(text, '/x/bad.md', 'bad');
        } catch (err) {
            error = err;
        }
        expect(error).toBeInstanceOf(ChangelogError);
        expect((error as ChangelogError).code).toBe('invalid-fragment');
        expect((error as ChangelogError).message).toContain('/x/bad.md');
        expect((error as ChangelogError).message).toContain(why);
    });

    it('collects only *.md files, ignores README.md, sorts by file name', () => {
        fragment('b-second', 'added', '- B');
        fragment('a-first', 'added', '- A');
        fragment('B-upper', 'added', '- Upper');
        writeFileSync(join(changes, 'README.md'), '# How to write a fragment\n');
        writeFileSync(join(changes, 'notes.txt'), 'not a fragment');
        mkdirSync(join(changes, 'dir.md'));
        expect(listFragmentFiles(changes)).toEqual(['B-upper.md', 'a-first.md', 'b-second.md']);
    });

    it('reports every invalid fragment at once', () => {
        fragment('ok', 'added', '- fine');
        fragment('bad-one', 'nope', '- x');
        fragment('bad-two', 'fixed', '');
        expect(() => readFragments(changes)).toThrow(/bad-one\.md[\s\S]*bad-two\.md/);
    });

    it('validates names: kebab-case only, never a path, never readme', () => {
        for (const good of ['fix-login', 'a', 'v2-api', 'feat-x-2']) {
            expect(validateFragmentName(good).valid, good).toBe(true);
        }
        for (const bad of [
            '',
            '../x',
            'a/b',
            'a\\b',
            'C:x',
            '/abs',
            '.',
            '..',
            'Upper',
            'with space',
            'trailing-',
            '-leading',
            'double--hyphen',
            'name.md',
            'readme',
        ]) {
            expect(validateFragmentName(bad).valid, bad).toBe(false);
        }
    });

    it('slugifies branch names', () => {
        expect(slugifyBranch('feat/changelog-fragments')).toBe('feat-changelog-fragments');
        expect(slugifyBranch('Fix/ISSUE_33..x')).toBe('fix-issue-33-x');
        expect(slugifyBranch('///')).toBe('change');
        expect(slugifyBranch('README')).toBe('change');
        expect(slugifyBranch('x'.repeat(80))).toHaveLength(60);
    });
});

describe('addFragment', () => {
    it('defaults the name to the branch and adds -2, -3 when taken', () => {
        const git = gitOn('feat/changelog-fragments');
        const opts = { type: 'added', message: '- **One.** First.' };
        const first = addFragment(root, '.rulebook', opts, { git });
        const second = addFragment(root, '.rulebook', opts, { git });
        const third = addFragment(root, '.rulebook', opts, { git });
        expect(first).toBe(join(changes, 'feat-changelog-fragments.md'));
        expect(second).toBe(join(changes, 'feat-changelog-fragments-2.md'));
        expect(third).toBe(join(changes, 'feat-changelog-fragments-3.md'));
        expect(readFileSync(first, 'utf-8')).toBe('---\ntype: added\n---\n- **One.** First.\n');
    });

    it('falls back to "change" outside git or on a detached HEAD', () => {
        expect(addFragment(root, '.rulebook', { type: 'fixed', message: 'x' }, { git: null })).toBe(
            join(changes, 'change.md')
        );
        expect(
            addFragment(root, '.rulebook', { type: 'fixed', message: 'y' }, { git: gitOn('HEAD') })
        ).toBe(join(changes, 'change-2.md'));
    });

    it('writes breaking, normalizes the type and turns a plain line into a bullet', () => {
        const file = addFragment(
            root,
            '.rulebook',
            { type: 'Removed', name: 'drop-x', breaking: true, message: '  Dropped X.  ' },
            { git: null }
        );
        const text = readFileSync(file, 'utf-8');
        expect(text).toBe('---\ntype: removed\nbreaking: true\n---\n- Dropped X.\n');
        // What add writes, the collector reads back.
        expect(readFragments(changes)[0]).toMatchObject({ type: 'removed', breaking: true });
    });

    it('keeps multi-paragraph markdown verbatim', () => {
        const message = 'Intro paragraph.\n\nSecond paragraph.';
        const file = addFragment(root, '.rulebook', { type: 'changed', name: 'multi', message });
        expect(readFileSync(file, 'utf-8')).toContain(`---\n${message}\n`);
    });

    it('refuses an existing explicit name, a bad name, a bad type and an empty message', () => {
        addFragment(root, '.rulebook', { type: 'added', name: 'taken', message: 'a' });
        const codeOf = (fn: () => unknown): string | undefined => {
            try {
                fn();
            } catch (err) {
                return err instanceof ChangelogError ? err.code : 'other';
            }
            return undefined;
        };
        expect(
            codeOf(() =>
                addFragment(root, '.rulebook', { type: 'added', name: 'taken', message: 'b' })
            )
        ).toBe('fragment-exists');
        expect(readFileSync(join(changes, 'taken.md'), 'utf-8')).toContain('- a');
        expect(
            codeOf(() =>
                addFragment(root, '.rulebook', { type: 'added', name: '../x', message: 'b' })
            )
        ).toBe('invalid-name');
        expect(
            codeOf(() =>
                addFragment(root, '.rulebook', { type: 'improved', name: 'y', message: 'b' })
            )
        ).toBe('invalid-type');
        expect(
            codeOf(() =>
                addFragment(root, '.rulebook', { type: 'added', name: 'y', message: ' \n ' })
            )
        ).toBe('empty-message');
        expect(existsSync(join(changes, 'y.md'))).toBe(false);
    });

    it('honors a custom rulebookDir', () => {
        const file = addFragment(root, 'custom-rb', { type: 'added', name: 'n', message: 'm' });
        expect(file).toBe(join(root, 'custom-rb', 'changes', 'n.md'));
    });
});

describe('release', () => {
    const release = (version: string, extra: { date?: string; dryRun?: boolean } = {}) =>
        releaseChangelog(root, '.rulebook', { version, ...extra }, { now: NOW });

    it('groups in Keep a Changelog order, breaking first and marked, files in name order', () => {
        changelog(`${CHANGELOG_HEADER}\n\n## [1.0.0] - 2026-01-01\n\n### Added\n\n- Old.\n`);
        fragment('z-sec', 'security', '- Patched Z.');
        fragment('b-add', 'added', '- B added.');
        fragment('a-add', 'added', '- A added.');
        fragment('c-break', 'added', '- C breaks.', true);
        fragment('d-break-marked', 'changed', '- **BREAKING:** D already marked.', true);
        fragment('e-fix', 'fixed', '- E fixed.');
        fragment('f-dep', 'deprecated', '- F deprecated.');
        fragment('g-rem', 'removed', 'G removed (no bullet).', true);

        const result = release('1.1.0');
        expect(result.status).toBe('released');
        expect(readChangelog()).toBe(
            [
                CHANGELOG_HEADER,
                '',
                '## [1.1.0] - 2026-12-08',
                '',
                '### Added',
                '',
                '- **BREAKING:** C breaks.',
                '- A added.',
                '- B added.',
                '',
                '### Changed',
                '',
                '- **BREAKING:** D already marked.',
                '',
                '### Deprecated',
                '',
                '- F deprecated.',
                '',
                '### Removed',
                '',
                '**BREAKING:** G removed (no bullet).',
                '',
                '### Fixed',
                '',
                '- E fixed.',
                '',
                '### Security',
                '',
                '- Patched Z.',
                '',
                '## [1.0.0] - 2026-01-01',
                '',
                '### Added',
                '',
                '- Old.',
                '',
            ].join('\n')
        );
        // Consumed fragments are gone; the folder's README would stay.
        expect(listFragmentFiles(changes)).toEqual([]);
    });

    it('merges a top [Unreleased] section with a suffix, keeping its free text and groups', () => {
        changelog(
            [
                '# Changelog',
                '',
                '## [Unreleased] — 7.6.0',
                '',
                'Team mode release notes.',
                '',
                '### Fixed',
                '',
                '- Existing fix.',
                '',
                '### Performance',
                '',
                '- Faster startup.',
                '',
                '### Added',
                '',
                '- Existing feature.',
                '',
                '## [7.5.0] - 2026-10-14',
                '',
                '- Older.',
                '',
            ].join('\n')
        );
        fragment('new-feature', 'added', '- New feature.');
        fragment('breaking-fix', 'fixed', '- Breaking fix.', true);

        const result = release('7.6.0', { date: '2026-12-09' });
        expect(result).toMatchObject({ status: 'released', mergedUnreleased: true });
        expect(readChangelog()).toBe(
            [
                '# Changelog',
                '',
                '## [7.6.0] - 2026-12-09',
                '',
                'Team mode release notes.',
                '',
                '### Added',
                '',
                '- Existing feature.',
                '- New feature.',
                '',
                '### Fixed',
                '',
                '- **BREAKING:** Breaking fix.',
                '- Existing fix.',
                '',
                '### Performance',
                '',
                '- Faster startup.',
                '',
                '## [7.5.0] - 2026-10-14',
                '',
                '- Older.',
                '',
            ].join('\n')
        );
    });

    it('releases an [Unreleased] section with no fragments', () => {
        changelog('# Changelog\n\n## [Unreleased]\n\n### Fixed\n\n- A fix.\n');
        expect(release('0.2.0').status).toBe('released');
        expect(readChangelog()).toBe(
            '# Changelog\n\n## [0.2.0] - 2026-12-08\n\n### Fixed\n\n- A fix.\n'
        );
    });

    it('inserts before the first version heading when there is no [Unreleased]', () => {
        changelog('# Changelog\n\nIntro.\n\n## [0.1.0] - 2026-01-01\n\n- First.\n');
        fragment('x', 'fixed', '- X.');
        release('0.1.1');
        expect(readChangelog()).toBe(
            '# Changelog\n\nIntro.\n\n## [0.1.1] - 2026-12-08\n\n### Fixed\n\n- X.\n\n## [0.1.0] - 2026-01-01\n\n- First.\n'
        );
    });

    it('appends after a header-only file and creates a missing file with the standard header', () => {
        changelog('# Changelog\n\nNotes.\n');
        fragment('x', 'added', '- X.');
        release('0.1.0');
        expect(readChangelog()).toBe(
            '# Changelog\n\nNotes.\n\n## [0.1.0] - 2026-12-08\n\n### Added\n\n- X.\n'
        );

        rmSync(changelogPath());
        fragment('y', 'added', '- Y.');
        release('0.2.0');
        expect(readChangelog()).toBe(
            `${CHANGELOG_HEADER}\n\n## [0.2.0] - 2026-12-08\n\n### Added\n\n- Y.\n`
        );
    });

    it('keeps CRLF line endings', () => {
        changelog('# Changelog\r\n\r\n## [Unreleased]\r\n\r\n- Loose.\r\n');
        fragment('x', 'added', '- X.');
        release('1.0.0');
        expect(readChangelog()).toBe(
            '# Changelog\r\n\r\n## [1.0.0] - 2026-12-08\r\n\r\n- Loose.\r\n\r\n### Added\r\n\r\n- X.\r\n'
        );
    });

    it('refuses a version that already exists, writing and deleting nothing', () => {
        const before = '# Changelog\n\n## [1.0.0] - 2026-01-01\n\n- Old.\n';
        changelog(before);
        fragment('x', 'added', '- X.');
        expect(() => release('1.0.0')).toThrow(/already has a \[1\.0\.0\] section/);
        expect(readChangelog()).toBe(before);
        expect(listFragmentFiles(changes)).toEqual(['x.md']);
    });

    it('validates every fragment before writing anything', () => {
        const before = '# Changelog\n';
        changelog(before);
        fragment('good', 'added', '- Good.');
        fragment('broken', 'whatever', '- Bad.');
        expect(() => release('1.0.0')).toThrow(/broken\.md/);
        expect(readChangelog()).toBe(before);
        expect(listFragmentFiles(changes)).toEqual(['broken.md', 'good.md']);
    });

    it('rejects a bad version or date', () => {
        fragment('x', 'added', '- X.');
        expect(() => release('v1')).toThrow(/not a semantic version/);
        expect(() => release('1.0.0', { date: '2026-02-30' })).toThrow(/not a valid YYYY-MM-DD/);
        expect(() => validateDate('2026-12-08')).not.toThrow();
    });

    it('does nothing, without writing, when there are no fragments and no [Unreleased]', () => {
        const before = '# Changelog\n\n## [Unreleased]\n\n## [1.0.0] - 2026-01-01\n\n- Old.\n';
        changelog(before);
        expect(release('1.0.0').status).toBe('nothing');
        expect(readChangelog()).toBe(before);
        rmSync(changelogPath());
        expect(release('1.0.0').status).toBe('nothing');
        expect(existsSync(changelogPath())).toBe(false);
    });

    it('is a no-op when run again for the same version', () => {
        fragment('x', 'added', '- X.');
        expect(release('1.0.0').status).toBe('released');
        const after = readChangelog();
        expect(release('1.0.0').status).toBe('nothing');
        expect(readChangelog()).toBe(after);
    });

    it('dry run writes and deletes nothing', () => {
        fragment('x', 'added', '- X.');
        const result = release('1.0.0', { dryRun: true });
        expect(result).toMatchObject({ status: 'dry-run', consumed: [join(changes, 'x.md')] });
        expect(existsSync(changelogPath())).toBe(false);
        expect(listFragmentFiles(changes)).toEqual(['x.md']);
    });

    it('keeps the fragments when the write fails', () => {
        fragment('x', 'added', '- X.');
        const failingFs: ChangelogFs = {
            ...nodeChangelogFs,
            writeFile: () => {
                throw new Error('disk full');
            },
        };
        expect(() =>
            releaseChangelog(root, '.rulebook', { version: '1.0.0' }, { fs: failingFs, now: NOW })
        ).toThrow('disk full');
        expect(listFragmentFiles(changes)).toEqual(['x.md']);
    });

    it('reports fragments it could not delete after writing', () => {
        fragment('x', 'added', '- X.');
        fragment('y', 'added', '- Y.');
        const stuckFs: ChangelogFs = {
            ...nodeChangelogFs,
            unlink: (path) => {
                if (path.endsWith('y.md')) throw new Error('locked');
                nodeChangelogFs.unlink(path);
            },
        };
        let error: unknown;
        try {
            releaseChangelog(root, '.rulebook', { version: '1.0.0' }, { fs: stuckFs, now: NOW });
        } catch (err) {
            error = err;
        }
        expect(error).toBeInstanceOf(ChangelogError);
        expect((error as ChangelogError).code).toBe('cleanup-failed');
        expect((error as ChangelogError).files).toEqual([join(changes, 'y.md')]);
        expect(readChangelog()).toContain('## [1.0.0] - 2026-12-08');
    });

    it('ignores ## lines inside fenced code blocks', () => {
        changelog('# Changelog\n\n## [Unreleased]\n\n- Example:\n\n```md\n## [9.9.9] - x\n```\n');
        expect(release('9.9.9').status).toBe('released');
        expect(readChangelog()).toContain(
            '## [9.9.9] - 2026-12-08\n\n- Example:\n\n```md\n## [9.9.9] - x\n```\n'
        );
    });

    it('preview renders an [Unreleased] heading without a version and writes nothing', () => {
        fragment('x', 'added', '- X.');
        const plan = planChangelog(root, '.rulebook', {}, { now: NOW });
        expect(plan?.section).toBe('## [Unreleased]\n\n### Added\n\n- X.');
        expect(existsSync(changelogPath())).toBe(false);
        expect(readdirSync(changes)).toEqual(['x.md']);
    });
});

describe('changelog CLI handlers', () => {
    let out: string[];
    beforeEach(() => {
        out = [];
        vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
            out.push(args.join(' '));
        });
        vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
            out.push(args.join(' '));
        });
    });
    afterEach(() => vi.restoreAllMocks());

    it('add requires --type and --message without a terminal', async () => {
        expect(
            await changelogAddCommand({ message: 'x' }, { projectRoot: root, isTTY: false })
        ).toBe(1);
        expect(out.join('\n')).toContain('--type is required');
        expect(
            await changelogAddCommand({ type: 'added' }, { projectRoot: root, isTTY: false })
        ).toBe(1);
        expect(out.join('\n')).toContain('--message is required');
        expect(existsSync(changes)).toBe(false);
    });

    it('add asks for what is missing in a terminal and prints the path', async () => {
        const code = await changelogAddCommand(
            { name: 'asked' },
            {
                projectRoot: root,
                isTTY: true,
                git: null,
                askType: async () => 'fixed',
                askMessage: async () => '**Asked.** Works.',
            }
        );
        expect(code).toBe(0);
        expect(out.join('\n')).toContain('.rulebook/changes/asked.md');
        expect(readFileSync(join(changes, 'asked.md'), 'utf-8')).toBe(
            '---\ntype: fixed\n---\n- **Asked.** Works.\n'
        );
    });

    it('add reports a taken name with exit 1', async () => {
        fragment('dup', 'added', '- A.');
        const code = await changelogAddCommand(
            { type: 'added', name: 'dup', message: 'B' },
            { projectRoot: root, isTTY: false }
        );
        expect(code).toBe(1);
        expect(out.join('\n')).toContain('already exists');
    });

    it('preview prints the section, or says there is nothing, with exit 0', async () => {
        expect(await changelogPreviewCommand({}, { projectRoot: root })).toBe(0);
        expect(out.join('\n')).toContain('Nothing to release');
        fragment('x', 'added', '- X.');
        expect(
            await changelogPreviewCommand({ version: '2.0.0' }, { projectRoot: root, now: NOW })
        ).toBe(0);
        expect(out.join('\n')).toContain('## [2.0.0] - 2026-12-08');
        expect(existsSync(changelogPath())).toBe(false);
    });

    it('release writes, reports, and fails with exit 1 on an existing version', async () => {
        fragment('x', 'added', '- X.');
        expect(await changelogReleaseCommand('1.0.0', {}, { projectRoot: root, now: NOW })).toBe(0);
        expect(out.join('\n')).toContain('package version was not changed');
        fragment('y', 'added', '- Y.');
        expect(await changelogReleaseCommand('1.0.0', {}, { projectRoot: root, now: NOW })).toBe(1);
        expect(out.join('\n')).toContain('already has a [1.0.0] section');
        expect(listFragmentFiles(changes)).toEqual(['y.md']);
    });
});
