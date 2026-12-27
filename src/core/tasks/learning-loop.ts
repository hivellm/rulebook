import type { LearningConfig } from './project-lessons.js';

/**
 * The learning loop (v8, docs/guides/techniques.md): what the operator corrects or
 * accepts has to be written down without the operator asking for it. The words
 * below only decide when to remind the agent, which then judges: they were tuned
 * on 884 real prompts, miss the subtle ones and take some questions for
 * corrections. Work that went by with nothing written down covers what they miss.
 */

/**
 * `asked`: the operator had to say "write this down", what the loop is there to avoid.
 * `rule`: a standing rule ("always", "never again"), which holds here or in every project.
 */
export type LearningSignal = 'asked' | 'rule' | 'correction' | 'accepted';

const STATE =
    '(ficou|ficaram|ta|tao|esta|estao|ficando|continua)( (mui\\w*|bem|bastante|ainda|meio|tao|super|uma?|um pouco))*';
const NOT = '(n|nao|nem)';

const ASKED =
    /\b(documentac\w*|manual|aprendizados?|anota|registra|vira (uma )?skill|(update|fix) the (docs|documentation|rules|manual)|(write|note) (this|that|it) down|document (this|that|it))\b/;

/** Only a statement: "does it never end?" is no rule, "it was never sent" a report. */
const RULE =
    /\b(diretiv\w*|diretriz\w*|(sempre|toda vez) (q|que)|(e|ser|fala|faz|usa\w*|comita\w*) sempre|(vc|voce) (tem|precisa) (q |que )?(comecar|passar|parar|aprender) (a|de|com)|(nunca|jamais)(?! (foi|foram|era|acab\w*|termin\w*|cheg\w*|teve|tive\w*|vi|consegu\w*|funcion\w*)\b)|como regra|(uma|nova) regra (nova|q|que|pra|para|pros)|na (sua )?memoria|de agora em diante|from now on|always|never(?! (was|been|got|ends?|finish\w*|work(s|ed)|saw|had)\b)|every time)\b/; // codespell:ignore funcion

const CORRECTION = new RegExp(
    '\\b(' +
        [
            'errad[oa]s?|exag[eo]r(ou|ad[oa]s?|aram)',
            `${NOT} (pode|podem|podemos) (mais |voltar a )?(acontecer|ter|ser)`,
            'jamais|nunca mais',
            `(ja|eu) (te )?(falei|disse|pedi)|${NOT} (te )?(mandei|pedi)`, // codespell:ignore te
            `${NOT} (e|era) (pra|para|pro|pros|pras)`,
            `${NOT} (to )?(gostei|gostando|curti)`,
            `${NOT} (ficou|ta|tao|esta) (\\w+ )?(bom|boa|legal|certo|natural)`,
            `${NOT} \\w+ (certo|direito)|${NOT} (resolveu|corrigiu|adiantou|mudou nada)`,
            'err(o|os|inhos?|ad[oa]s?|adamente)|defeitos?|caroco\\w*|distorc(ao|oes)|distorcid[oa]s?|deformac\\w*|pessim\\w*',
            // "tem q deixar o titulo menor", "faz uma capa mais alegre neh"
            '(tem|tinha) (q|que) (deixar|melhorar|arrumar|corrigir|consertar|ajustar|detalhar|refazer|mudar|tirar|aumentar|diminuir)',
            '(mais|menos) \\w+ (ne|neh|po|poh|porra)',
            '(poderia|podia|deveria) (ta|estar|ter)',
            'parad[oa]s? (pq|porque|por que)',
            '(achei|acho|acrei) (\\w+ ){0,5}(ruim|ruins|fei[oa]s?|frac[oa]s?|estranh[oa]s?)',
            // "nem perto do modelo", "ta mal formatada", "vc n ta salvando"
            'nem perto d\\w+|muito melhor (q|que) (isso|esse|essa)|mal (feit|formatad|organizad|posicionad|acabad)[oa]s?',
            `(vc|voce) ${NOT} (ta|esta) \\w+ndo`,
            `(vc|voce|tu) (ja |se )?esqueceu|${NOT} faz (o menor|nenhum) sentido|solucao (\\w+ )?(porca|ruim|burra)|gambiarra`,
            // "saiu com uns erros", "a lentidao ainda continua", "gastou todos os creditos" // codespell:ignore erros
            '(vari[oa]s|muit[oa]s|uns|umas) (problemas?|erros?|bugs?|falhas?)|ainda continua', // codespell:ignore erros
            '(explodiu|estourou|gastou|queimou) (\\w+ ){0,3}(tokens?|limites?|creditos?|contas?)|(assim|desse jeito) (ta|fica|e) (foda|dificil|complicado)',
            '(vc|voce|tu) e (bem |muito )?(ruim|pessimo|burro)|totalmente (escur|pret|branc)[oa]s?|passando (por )?dentro d\\w+', // codespell:ignore branc
            'sem (nenhum |nenhuma )?(relevo|textura|detalhes?|volume|vida|graca|definicao)',
            'mui\\w* (mole|lis[oa]|dur[oa]|escur[oa]|clar[oa]|grande|pequen[oa]|fin[oa]|gross[oa]|parecid[oa]|artificial|sec[oa])s?',
            '(uma?|q|que) (\\w+ )?(merda|lixo|bosta|porcaria)',
            // "o rodape destoa do resto", "ficou largo demais", "fora do padrao"
            `d[ei]sto(a|am|ando|antes?)|${STATE} \\w+ demais(?! de bo[am]\\b)|fora d[oe] (estilo|padrao)`,
            `${STATE} (merda|lixo|bosta|ruim|ruins|horrivel|horriveis|fei[oa]s?|estranh[oa]s?|invertid[oa]s?|deformad[oa]s?|tort[oa]s?|quebrad[oa]s?|dur[oa]s?|flutuando|igual)`,
            `(vc|voce) ${NOT} (fez|seguiu)`,
            `(mais|mas|so q|so que) ${NOT} (aparece\\w*|funciona\\w*)`,
            "wrong|broken|not what i (asked|wanted)|(already|just) (told|asked) you|never (do|again)|(don't|do not) like|looks (bad|awful|off)",
        ].join('|') +
        ')\\b'
);
/** Only a statement: as a question it asks for progress. */
const STILL = /\bainda (n|nao|ta|tao|esta)\b|\bstill (not|broken|wrong|doesn't|does not)\b/;

const ACCEPTED = new RegExp(
    '\\b(' +
        [
            `${STATE} (bom|boa|otim[oa]|excelente|perfeit[oa]|incrivel|incriveis|maravilhos[oa]|show|foda(?! (de|pra|d) )|lind[oa]|bonit[oa]|bacana|legal|top|animal|do caralho)`,
            'surreal de (bom|boa)|absurdamente (bom|boa|boas|bons)|perfeit[oa]|parabens|aprovad[oa]|aprovei|aprovando|gostei|adorei|amei|curti|mandou bem',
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
    if (RULE.test(text) && !text.endsWith('?')) return 'rule';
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
    rule: 'reads as a standing rule. Follow it now and write it where it holds: only here, in the rules of this project; in every project, `rulebook operator add "…"` (~/.claude/operator.md). Already written and broken again? Make it a test, script or hook',
    correction:
        'reads as a correction. Fix it, then write down why it happened and what catches it next time, without being asked',
    accepted:
        'reads as an accepted result. Write down what it started from, what made the difference and where it is, as the reference for the next one, without being asked',
};

/** What to do about the prompt that just came in. */
export function signalLine(id: string, signal: LearningSignal, config: LearningConfig): string {
    return (
        `Learning: ${id} ${HOW[signal]} (${learningPlaces(config)}). ` +
        `Then checkpoint learned:["${id}: what, file"], or "${id}: nothing new, because …".`
    );
}

export interface LearningDue {
    /** Corrections and accepted results by name; empty when only work went by. */
    pending: string;
    prompts: number;
    compactions: number;
    /** What was finished meanwhile, by name. */
    finished: string;
}

/**
 * What is still not written down. Named things are acted on; a bare count was passed
 * over eight times out of eight (2026-12-26), so work is named by what it finished.
 */
export function dueLine(due: LearningDue, config: LearningConfig): string {
    const compactions = due.compactions > 0 ? ` and ${due.compactions} compaction(s)` : '';
    const what = due.pending
        ? `not written down yet: ${due.pending}.`
        : `nothing written down for ${due.prompts} prompt(s)${compactions}` +
          (due.finished ? `; finished meanwhile: ${due.finished}` : '') +
          '. Which cause, limit or way that failed did this work teach?';
    return (
        `Learning: ${what} Record it now, or give it to an agent: ${learningPlaces(config)}. ` +
        'Then checkpoint learned:["rN: what, file"], or ["nothing new, because …"] for all of them.'
    );
}

/** The same, when the turn is about to end with it still open. */
export function gateLine(due: LearningDue, config: LearningConfig): string {
    return (
        `${dueLine(due, config)} This is asked once before you stop, so that closing the session loses nothing. ` +
        'If the work it belongs to is not finished, say so in one line and stop. The operator has your last message: do not repeat it.'
    );
}
