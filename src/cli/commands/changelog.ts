/**
 * `rulebook changelog add | preview | release` (issue #33): each change is a
 * fragment in `<rulebookDir>/changes/`, collected into CHANGELOG.md at release
 * time (docs/guides/changelog-fragments.md).
 *
 * Each command returns its exit code instead of exiting, and takes injectable
 * side effects (project root, fs, git, clock, prompts) so tests need neither a
 * terminal nor the machine's git.
 */

import chalk from 'chalk';
import { relative, sep } from 'path';
import {
    CHANGE_TYPES,
    ChangelogError,
    addFragment,
    type ChangelogFs,
    type ChangelogGit,
} from '../../core/changelog/fragments.js';
import { planChangelog, releaseChangelog } from '../../core/changelog/release.js';
import { readRulebookDir } from './team.js';

/** Side effects of the changelog commands, injectable for tests. */
export interface ChangelogCommandDeps {
    /** Project root; defaults to the current directory. */
    projectRoot?: string;
    fs?: ChangelogFs;
    /** git for the default fragment name; null = not a git repository. */
    git?: ChangelogGit | null;
    now?: () => Date;
    /** Defaults to `process.stdin.isTTY`. */
    isTTY?: boolean;
    /** Ask for the change type (TTY only). */
    askType?: () => Promise<string>;
    /** Ask for the entry text (TTY only). */
    askMessage?: () => Promise<string>;
}

async function defaultAskType(): Promise<string> {
    const inquirer = (await import('inquirer')).default;
    const { type } = await inquirer.prompt<{ type: string }>([
        { type: 'list', name: 'type', message: 'Type of change', choices: [...CHANGE_TYPES] },
    ]);
    return type;
}

async function defaultAskMessage(): Promise<string> {
    const inquirer = (await import('inquirer')).default;
    const { message } = await inquirer.prompt<{ message: string }>([
        {
            type: 'input',
            name: 'message',
            message: 'Entry (markdown, e.g. **Short title.** What changed for the user)',
            validate: (v: string) => (v.trim() ? true : 'The entry cannot be empty'),
        },
    ]);
    return message;
}

function context(deps: ChangelogCommandDeps): { projectRoot: string; rulebookDir: string } {
    const projectRoot = deps.projectRoot ?? process.cwd();
    return { projectRoot, rulebookDir: readRulebookDir(projectRoot) };
}

function display(projectRoot: string, path: string): string {
    return relative(projectRoot, path).split(sep).join('/');
}

/** Print a changelog failure; anything that is not a ChangelogError is rethrown. */
function fail(err: unknown): number {
    if (!(err instanceof ChangelogError)) throw err;
    console.error(chalk.red(`❌ ${err.message}`));
    return 1;
}

/**
 * `rulebook changelog add`: write one fragment. Without a terminal, `--type`
 * and `--message` are required; in a terminal the missing ones are asked.
 */
export async function changelogAddCommand(
    options: { type?: string; name?: string; breaking?: boolean; message?: string },
    deps: ChangelogCommandDeps = {}
): Promise<number> {
    const { projectRoot, rulebookDir } = context(deps);
    const isTTY = deps.isTTY ?? process.stdin.isTTY === true;
    let { type, message } = options;
    if (type === undefined || message === undefined) {
        if (!isTTY) {
            console.error(
                chalk.red(
                    `❌ ${type === undefined ? '--type' : '--message'} is required without a terminal ` +
                        `(rulebook changelog add --type <${CHANGE_TYPES.join('|')}> --message "<markdown>")`
                )
            );
            return 1;
        }
        type ??= await (deps.askType ?? defaultAskType)();
        message ??= await (deps.askMessage ?? defaultAskMessage)();
    }
    try {
        const file = addFragment(
            projectRoot,
            rulebookDir,
            { type, message, name: options.name, breaking: options.breaking },
            { fs: deps.fs, git: deps.git }
        );
        console.log(chalk.green(`✓ Wrote ${display(projectRoot, file)}`));
        return 0;
    } catch (err) {
        return fail(err);
    }
}

/** `rulebook changelog preview`: print the section a release would write; never writes. */
export async function changelogPreviewCommand(
    options: { version?: string },
    deps: ChangelogCommandDeps = {}
): Promise<number> {
    const { projectRoot, rulebookDir } = context(deps);
    try {
        const plan = planChangelog(projectRoot, rulebookDir, { version: options.version }, deps);
        if (!plan) {
            console.log(
                `Nothing to release: no fragments in ${rulebookDir}/changes/ and no [Unreleased] section.`
            );
            return 0;
        }
        console.log(plan.section);
        return 0;
    } catch (err) {
        return fail(err);
    }
}

/**
 * `rulebook changelog release <version>`: collect the fragments (and any
 * `[Unreleased]` section) into CHANGELOG.md and delete them. Does not bump
 * the package version.
 */
export async function changelogReleaseCommand(
    version: string,
    options: { date?: string; dryRun?: boolean },
    deps: ChangelogCommandDeps = {}
): Promise<number> {
    const { projectRoot, rulebookDir } = context(deps);
    try {
        const result = releaseChangelog(
            projectRoot,
            rulebookDir,
            { version, date: options.date, dryRun: options.dryRun },
            deps
        );
        if (result.status === 'nothing') {
            console.log(
                `Nothing to release: no fragments in ${rulebookDir}/changes/ and no [Unreleased] section. CHANGELOG.md was not changed.`
            );
            return 0;
        }
        console.log(result.section);
        console.log('');
        const fragments = `${result.consumed.length} fragment${result.consumed.length === 1 ? '' : 's'}`;
        const from = result.mergedUnreleased
            ? `${fragments} + the [Unreleased] section`
            : fragments;
        if (result.status === 'dry-run') {
            console.log(chalk.yellow(`Dry run: would write [${version}] from ${from}.`));
        } else {
            console.log(
                chalk.green(
                    `✓ ${display(projectRoot, result.changelogPath)}: [${version}] from ${from}; fragments deleted.`
                )
            );
            console.log(chalk.gray('  The package version was not changed.'));
        }
        return 0;
    } catch (err) {
        return fail(err);
    }
}
