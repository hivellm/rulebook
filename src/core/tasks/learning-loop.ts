import type { LearningConfig } from './project-lessons.js';

/**
 * The learning loop (v8, docs/guides/techniques.md): what the operator corrects or
 * accepts has to be written down without the operator asking for it. The words
 * below only decide when to remind the agent, which then judges: they were tuned
 * on 884 real prompts, miss the subtle ones and take some questions for
 * corrections. A count of prompts covers what they miss.
 */

/** `asked`: the operator had to say "write this down", what the loop is there to avoid. */
export type LearningSignal = 'asked' | 'correction' | 'accepted';

/** Prompts since the last record after which the agent is asked, signal or not. */
export const PROMPTS_WITHOUT_RECORD = 8;

const STATE =
    '(ficou|ficaram|ta|tao|esta|estao|ficando|continua)( (mui\\w*|bem|bastante|ainda|meio|tao|super|uma?|um pouco))*';
const NOT = '(n|nao|nem)';

const ASKED =
    /\b(diretiv\w*|diretriz\w*|documentac\w*|manual|anota|registra|vira (uma )?skill|(update|fix) the (docs|documentation|rules|manual)|(write|note) (this|that|it) down|document (this|that|it))\b/;

const CORRECTION = new RegExp(
    '\\b(' +
        [
            'errad[oa]s?',
            `${NOT} (pode|podem|podemos) (mais |voltar a )?(acontecer|ter|ser)`,
            'jamais|nunca mais',
            '(ja|eu) (te )?(falei|disse|pedi)',
            `${NOT} (e|era) (pra|para)`,
            `${NOT} (to )?(gostei|gostando|curti)`,
            `${NOT} (ficou|ta|tao|esta) (\\w+ )?(bom|boa|legal|certo|natural)`,
            `${NOT} \\w+ (certo|direito)`,
            'err(o|os|inhos?|ad[oa]s?|adamente)|defeitos?|caroco\\w*|distorc(ao|oes)|distorcid[oa]s?|deformac\\w*|pessim\\w*',
            // "tem q deixar o nariz menos poroso", "faz umas unhas mais malignas neh"
            '(tem|tinha) (q|que) (deixar|melhorar|arrumar|corrigir|consertar|ajustar|detalhar|refazer|mudar|tirar|aumentar|diminuir)',
            '(mais|menos) \\w+ (ne|neh|po|poh|porra)',
            '(poderia|podia|deveria) (ta|estar|ter)',
            'parad[oa]s? (pq|porque|por que)',
            'sem (nenhum |nenhuma )?(relevo|textura|detalhes?|volume|vida|graca|definicao)',
            'mui\\w* (mole|lis[oa]|dur[oa]|escur[oa]|clar[oa]|grande|pequen[oa]|fin[oa]|gross[oa]|parecid[oa]|artificial|sec[oa])s?',
            '(uma?|q|que) (\\w+ )?(merda|lixo|bosta|porcaria)',
            `${STATE} (merda|lixo|bosta|ruim|ruins|horrivel|horriveis|fei[oa]s?|estranh[oa]s?|invertid[oa]s?|deformad[oa]s?|tort[oa]s?|quebrad[oa]s?|dur[oa]s?|flutuando|igual)`,
            `(vc|voce) ${NOT} (fez|seguiu)`,
            "wrong|broken|not what i (asked|wanted)|(already|just) (told|asked) you|never (do|again)|(don't|do not) like|looks (bad|awful|off)",
        ].join('|') +
        ')\\b'
);
/** Only a statement: as a question it asks for progress. */
const STILL = /\bainda (n|nao|ta|tao|esta)\b|\bstill (not|broken|wrong|doesn't|does not)\b/;

const ACCEPTED = new RegExp(
    '\\b(' +
        [
            `${STATE} (bom|boa|otim[oa]|excelente|perfeit[oa]|incrivel|incriveis|maravilhos[oa]|show|foda|lind[oa]|bonit[oa]|bacana|legal|top|animal|do caralho)`,
            'perfeit[oa]|parabens|aprovad[oa]|aprovei|aprovando|gostei|adorei|amei|curti|mandou bem',
            'looks (good|great|perfect)|perfect|approved|well done|great job|love it',
        ].join('|') +
        ')\\b'
);

export function learningSignal(prompt: string): LearningSignal | null {
    const text = prompt
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    if (ASKED.test(text)) return 'asked';
    if (CORRECTION.test(text) || (!text.endsWith('?') && STILL.test(text))) return 'correction';
    return ACCEPTED.test(text) ? 'accepted' : null;
}

/** Where this project writes down what it learned. */
export function learningPlaces(config: LearningConfig): string {
    const own = (config.lessons ?? []).join(', ');
    const lessons = own
        ? `lesson (cause, fix, check) in ${own}, one file each like those there; search it first`
        : 'lesson with `rulebook learn add --technique … --title … --content "cause, fix" --check …`';
    const update = (config.update ?? []).join(', ');
    return update ? `${lessons}; rule, guide, manual or skill it changes: ${update}` : lessons;
}

const HOW: Record<LearningSignal, string> = {
    asked: 'asks to write something down: do it in this block of work, in every place it belongs',
    correction:
        'reads as a correction. Fix it, then write down why it happened and what catches it next time, without being asked',
    accepted:
        'reads as an accepted result. Write down what it started from, what made the difference and where it is, as the reference for the next one, without being asked',
};

/** What to do about the prompt that just came in. */
export function signalLine(id: string, signal: LearningSignal, config: LearningConfig): string {
    return (
        `Learning: ${id} ${HOW[signal]} (${learningPlaces(config)}). ` +
        `Then checkpoint learned:["${id}: what, where"], or "${id}: nothing new, because …".`
    );
}

/** What is still not written down. */
export function dueLine(pending: string, prompts: number, config: LearningConfig): string {
    const what = pending
        ? `not written down yet: ${pending}`
        : `${prompts} prompts since anything was written down. Did a correction, an accepted result or a hard-won cause go by`;
    return (
        `Learning: ${what}${pending ? '.' : '?'} Record it now, or give it to an agent: ${learningPlaces(config)}. ` +
        'Then checkpoint learned:["rN: what, where"], or ["nothing new, because …"] for all of them.'
    );
}
