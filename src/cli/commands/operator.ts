import { addOperatorRule, operatorPath, readOperator } from '../../core/sessions/operator.js';

export interface OperatorCommandDeps {
    home?: string;
    log?: (line: string) => void;
}

/** `rulebook operator [add <rule>]` — how the operator works, in every project. */
export async function operatorCommand(
    rule: string | undefined,
    deps: OperatorCommandDeps = {}
): Promise<number> {
    const log = deps.log ?? console.log;
    if (rule === undefined) {
        log(operatorPath(deps.home));
        log((await readOperator(deps.home)) ?? 'No rule yet: rulebook operator add "…"');
        return 0;
    }
    try {
        const added = await addOperatorRule(rule, deps.home);
        log(`${added ? 'Added to' : 'Already in'} ${operatorPath(deps.home)}`);
        return 0;
    } catch (error) {
        log(error instanceof Error ? error.message : String(error));
        return 1;
    }
}
