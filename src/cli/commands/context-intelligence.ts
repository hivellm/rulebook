import chalk from 'chalk';
import ora from 'ora';

// Context Intelligence Layer commands (v4.4)

export async function decisionCreateCommand(
    title: string,
    options: { context?: string; relatedTask?: string }
): Promise<void> {
    const { DecisionManager } = await import('../../core/tasks/decision-manager.js');
    const mgr = new DecisionManager(process.cwd());
    const spinner = ora('Creating decision...').start();
    try {
        const d = await mgr.create(title, {
            context: options.context,
            relatedTasks: options.relatedTask ? [options.relatedTask] : undefined,
        });
        spinner.succeed(`Decision ADR-${String(d.id).padStart(3, '0')}: ${d.title} (${d.status})`);
    } catch (error) {
        spinner.fail(`Failed: ${String(error)}`);
    }
}

export async function decisionListCommand(options: { status?: string }): Promise<void> {
    const { DecisionManager } = await import('../../core/tasks/decision-manager.js');
    const mgr = new DecisionManager(process.cwd());
    const decisions = await mgr.list(options.status as any);
    if (decisions.length === 0) {
        console.log(chalk.dim('No decisions found.'));
        return;
    }
    for (const d of decisions) {
        const badge =
            d.status === 'accepted'
                ? chalk.green(d.status)
                : d.status === 'superseded'
                  ? chalk.dim(d.status)
                  : chalk.yellow(d.status);
        console.log(`  ADR-${String(d.id).padStart(3, '0')}  ${d.title}  ${badge}`);
    }
}

export async function decisionShowCommand(id: string): Promise<void> {
    const { DecisionManager } = await import('../../core/tasks/decision-manager.js');
    const mgr = new DecisionManager(process.cwd());
    const result = await mgr.show(parseInt(id));
    if (!result) {
        console.log(chalk.red(`Decision ${id} not found.`));
        return;
    }
    console.log(result.content);
}

export async function decisionSupersedeCommand(oldId: string, newId: string): Promise<void> {
    const { DecisionManager } = await import('../../core/tasks/decision-manager.js');
    const mgr = new DecisionManager(process.cwd());
    const ok = await mgr.supersede(parseInt(oldId), parseInt(newId));
    if (ok) {
        console.log(chalk.green(`Decision ${oldId} superseded by ${newId}.`));
    } else {
        console.log(chalk.red(`Decision ${oldId} not found.`));
    }
}

export async function knowledgeAddCommand(
    type: string,
    title: string,
    options: { category?: string; description?: string }
): Promise<void> {
    const { KnowledgeManager } = await import('../../core/tasks/knowledge-manager.js');
    const mgr = new KnowledgeManager(process.cwd());
    const spinner = ora('Adding knowledge entry...').start();
    try {
        const entry = await mgr.add(type as any, title, {
            category: (options.category ?? 'code') as any,
            description: options.description ?? '',
        });
        spinner.succeed(`${entry.type}: ${entry.title} (${entry.category})`);
    } catch (error) {
        spinner.fail(`Failed: ${String(error)}`);
    }
}

export async function knowledgeListCommand(options: {
    type?: string;
    category?: string;
}): Promise<void> {
    const { KnowledgeManager } = await import('../../core/tasks/knowledge-manager.js');
    const mgr = new KnowledgeManager(process.cwd());
    const entries = await mgr.list(options.type as any, options.category as any);
    if (entries.length === 0) {
        console.log(chalk.dim('No knowledge entries found.'));
        return;
    }
    for (const e of entries) {
        const badge = e.type === 'pattern' ? chalk.green('pattern') : chalk.red('anti-pattern');
        console.log(`  ${badge}  ${e.title}  ${chalk.dim(e.category)}`);
    }
}

export async function knowledgeShowCommand(id: string): Promise<void> {
    const { KnowledgeManager } = await import('../../core/tasks/knowledge-manager.js');
    const mgr = new KnowledgeManager(process.cwd());
    const result = await mgr.show(id);
    if (!result) {
        console.log(chalk.red(`Knowledge entry "${id}" not found.`));
        return;
    }
    console.log(result.content);
}

export async function knowledgeRemoveCommand(id: string): Promise<void> {
    const { KnowledgeManager } = await import('../../core/tasks/knowledge-manager.js');
    const mgr = new KnowledgeManager(process.cwd());
    const ok = await mgr.remove(id);
    if (ok) {
        console.log(chalk.green(`Knowledge entry "${id}" removed.`));
    } else {
        console.log(chalk.red(`Knowledge entry "${id}" not found.`));
    }
}

export async function learnCaptureCommand(options: {
    title?: string;
    content?: string;
    relatedTask?: string;
    tags?: string;
    technique?: string;
    check?: string;
    proven?: boolean;
    reference?: boolean;
}): Promise<void> {
    const { LearnManager, nextStep } = await import('../../core/tasks/learn-manager.js');
    const mgr = new LearnManager(process.cwd());
    const title = options.title ?? 'Untitled learning';
    const content = options.content ?? '';
    const tags = options.tags ? options.tags.split(',').map((t) => t.trim()) : [];

    const spinner = ora('Capturing learning...').start();
    try {
        const learning = await mgr.capture(title, content, {
            source: 'manual',
            relatedTask: options.relatedTask,
            tags,
            technique: options.technique,
            check: options.check,
            proven: options.proven,
            reference: options.reference,
        });
        spinner.succeed(`Learning captured: ${learning.title} (${learning.id})`);
        const next = nextStep(learning);
        if (next) console.log(`  Next: ${next}`);
    } catch (error) {
        spinner.fail(`Failed: ${String(error)}`);
    }
}

export async function learnListCommand(options: { limit?: string }): Promise<void> {
    const { LearnManager } = await import('../../core/tasks/learn-manager.js');
    const mgr = new LearnManager(process.cwd());
    const limit = options.limit ? parseInt(options.limit) : undefined;
    const learnings = await mgr.list(limit);
    if (learnings.length === 0) {
        console.log(chalk.dim('No learnings found.'));
        return;
    }
    for (const l of learnings) {
        const badge = l.source === 'task-archive' ? chalk.yellow('archive') : chalk.dim('manual');
        const promoted = l.promotedTo ? chalk.green(` → ${l.promotedTo.type}`) : '';
        const technique = l.technique ? chalk.cyan(`  ${l.technique}`) : '';
        const retired = l.retired ? chalk.dim('  retired') : '';
        console.log(`  ${badge}  ${l.title}${promoted}${technique}${retired}`);
    }
}

type Log = (line: string) => void;

/** `rulebook learn brief [technique]`: what to read before that kind of work. */
export async function learnBriefCommand(
    technique?: string,
    log: Log = console.log,
    projectRoot: string = process.cwd()
): Promise<number> {
    const { LearnManager } = await import('../../core/tasks/learn-manager.js');
    const mgr = new LearnManager(projectRoot);
    const brief = technique ? await mgr.brief(technique) : null;
    if (!brief) {
        const known = await mgr.techniques();
        if (technique) log(`No lessons under "${technique}" yet.`);
        log(
            known.length === 0
                ? 'No techniques recorded. Start one: rulebook learn capture --technique <name> …'
                : `Techniques: ${known.map((t) => `${t.name} (${t.lessons})`).join(', ')}`
        );
        return 0;
    }
    log(`Technique: ${brief.technique}`);
    if (brief.skill) log(`Procedure: ${brief.skill}`);
    if (brief.references.length > 0) {
        log('Start from (accepted by the operator):');
        for (const r of brief.references) log(`  - ${r.title}: ${r.content}  [${r.id}]`);
    }
    const print = (heading: string, lessons: typeof brief.lessons): void => {
        if (lessons.length === 0) return;
        log(heading);
        for (const l of lessons) {
            const marks = [l.seen > 1 ? `seen ${l.seen}×` : '', l.proven ? '' : 'not proven yet'];
            const note = marks.filter(Boolean).join(', ');
            log(`  - ${l.title}${note ? ` (${note})` : ''}  [${l.id}]`);
            if (l.lesson) log(`    ${l.lesson}`);
            log(`    check: ${l.check}`);
        }
    };
    print(
        'Came back although the procedure teaches it (needs a test, script or hook):',
        brief.cameBack
    );
    print('Lessons not in the procedure yet:', brief.lessons);
    if (brief.more.length > 0) log('More, by title:');
    for (const title of brief.more) log(`  - ${title}`);
    if (brief.lessons.length + brief.cameBack.length > 0) {
        log('Whole text: the file in brackets, or .rulebook/learnings/<id>.md');
    }
    if (brief.next) log(`Next: ${brief.next}`);
    return 0;
}

export async function learnRetireCommand(
    id: string,
    reason: string,
    log: Log = console.log,
    projectRoot: string = process.cwd()
): Promise<number> {
    const { LearnManager } = await import('../../core/tasks/learn-manager.js');
    try {
        const learning = await new LearnManager(projectRoot).retire(id, reason);
        log(learning ? `Retired: ${learning.title}` : `Learning "${id}" not found.`);
        return learning ? 0 : 1;
    } catch (error) {
        log(`Failed: ${String(error)}`);
        return 1;
    }
}

export async function learnPromoteCommand(
    id: string,
    target: string,
    options: { title?: string }
): Promise<void> {
    const { LearnManager } = await import('../../core/tasks/learn-manager.js');
    const mgr = new LearnManager(process.cwd());

    if (target !== 'knowledge' && target !== 'decision' && target !== 'skill') {
        console.log(chalk.red('Target must be "knowledge", "decision" or "skill".'));
        return;
    }

    const spinner = ora(`Promoting learning to ${target}...`).start();
    try {
        const result = await mgr.promote(id, target, { title: options.title });
        if (!result) {
            spinner.fail(`Learning "${id}" not found.`);
            return;
        }
        spinner.succeed(
            result.path
                ? `Learning promoted to skill "${result.id}" → ${result.path} (${result.next ?? 'tighten it into a procedure'})`
                : `Learning promoted to ${result.type} (id: ${result.id}).`
        );
    } catch (error) {
        spinner.fail(`Failed: ${String(error)}`);
    }
}
