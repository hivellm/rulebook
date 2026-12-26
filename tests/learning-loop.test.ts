import { describe, it, expect } from 'vitest';
import {
    dueLine,
    learningPlaces,
    learningSignal,
    signalLine,
} from '../src/core/tasks/learning-loop';
import { parseLesson } from '../src/core/tasks/project-lessons';

/** The learning loop (v8, docs/guides/techniques.md): prompts as an operator types them. */
describe('learningSignal', () => {
    it.each([
        ['ficou excelente, anota isso no manual', 'asked'],
        ['atualiza as diretivas pra isso nao acontecer mais', 'rule'],
        ['update the docs with this', 'asked'],
        ['errou as pernas de novo, precisa reforcar o aprendizado', 'asked'],
        ['pq vc mudou o rosto ? eu nao mandei vc trocar isso', 'correction'],
        ['a asa da galinha ficou bem deformada', 'correction'],
        ['não gostei do cenário', 'correction'],
        ['o telhado n ficou boa a pintura', 'correction'],
        ['o bixo ainda ta flutuando', 'correction'],
        ['this is wrong, I already told you', 'correction'],
        ['ficou excelente, eu so reduziria a luz q ta muito estranha', 'correction'],
        ['o cabelo nao cai certo', 'correction'],
        ['esse rosto ta muiso liso', 'correction'],
        ['ainda tem uns errinhos na base', 'correction'],
        ['ta sem relevo, com uns caroco estranho', 'correction'],
        ['tem distorcoes na coxa dela', 'correction'],
        ['erro no sinto', 'correction'],
        ['isso n faz o menor sentido, vc fez a solucao mais porca possivel', 'correction'],
        ['ja falei pra refazer e tu esqueceu dinovo', 'correction'],
        ['nao faz sentido mais manter esse relatorio', null],
        ['isso n ta nem perto do outro, da pra fazer bem melhor', 'correction'],
        ['pra mim ta muito mal formatada a quarta edicao', 'correction'],
        ['vc n ta atualizando de fato o conteudo', 'correction'],
        ['acho q exagerou um pouco, deixa mais parecido com o da unreal', 'correction'],
        ['unhas tao pessimas', 'correction'],
        ['poh faz umas unhas mais malignas neh', 'correction'],
        ['tem q detalhar os cotovelos', 'correction'],
        ['algumas escamas estao por baixo do pano erradamente', 'correction'],
        ['vc recorre muito ao python enquanto poderia ta criando ferramentas', 'correction'],
        ['e c ta parado pq carai ?', 'correction'],
        ['sempre q eu mandar gerar tag e pra fazer no gitlab', 'rule'],
        ['fala em pt-br, isso e uma diretiva', 'rule'],
        ['bota isso como uma regra pros proximos ser assim', 'rule'],
        ['never push without asking', 'rule'],
        ['uma coisa q vc tem q comecar a fazer e ser critico', 'rule'],
        ['o relatorio nunca foi enviado', null],
        ['parece q as tasks nunca acaba', null],
        ['it never worked', null],
        ['kd a versao final n acaba nunca ?', null],
        ['c n me falha memoria ja foi pago', null],
        ['ficou muito bom, faz os outros', 'accepted'],
        ['essa iluminacao ficou incrivel', 'accepted'],
        ['gostei das referencias', 'accepted'],
        ['looks great, ship it', 'accepted'],
        ['terminou? pq ainda ta in progress?', null],
        ['vai ajustando as pecas, lembra de nao distorcer a mesh', null],
        ['abre o catalogo', null],
        ['which version is this?', null],
    ])('%s → %s', (prompt, signal) => {
        expect(learningSignal(prompt)).toBe(signal);
    });

    it('names the places of the project, or the rulebook command without any', () => {
        const config = { lessons: ['Docs/Lessons'], update: ['Docs/Rules'] };
        expect(learningPlaces(config)).toMatch(/Docs\/Lessons.*search it first.*Docs\/Rules/);
        expect(learningPlaces({})).toContain('rulebook learn add');
        expect(signalLine('r3', 'correction', config)).toContain('learned:["r3: what, file"]');
        const work = { pending: '', prompts: 9, compactions: 2, finished: 'r7 "bloom"' };
        expect(dueLine(work, config)).toMatch(/9 prompt.* 2 compaction.*r7 "bloom"/);
        expect(dueLine({ ...work, pending: 'r8 "x"' }, config)).toContain('yet: r8 "x"');
    });
});

describe('parseLesson', () => {
    const body =
        '# Raise the roughness first\n\n**Symptom.** Pale.\n\n**Cause.** One broad\nhighlight.\n\n**Fix.** 0.82.\n\n**Check.** Unlit beside lit.\n';

    it('reads metadata in a leading comment, sections, and the file name', () => {
        const meta = {
            stages: ['painting', 'low_uv'],
            fix: 'validated',
            recurrences: 3,
            date: '2026-12-01',
            checks: [{ check: 'visual', scope: 'unused: the text has one' }],
        };
        const text = `<!-- LESSON_JSON_BEGIN\n${JSON.stringify(meta, null, 2)}\nLESSON_JSON_END -->\n${body}`;
        expect(parseLesson('Docs/Lessons/wing-pale.md', text.replace(/\n/g, '\r\n'))).toMatchObject(
            {
                id: 'Docs/Lessons/wing-pale.md',
                title: 'Raise the roughness first',
                content: 'Cause: One broad\nhighlight. Fix: 0.82.',
                check: 'Unlit beside lit.',
                techniques: ['painting', 'low_uv', 'wing'],
                occurrences: 3,
                proven: true,
            }
        );
    });

    it('reads front matter and plain files, and leaves superseded ones out of force', () => {
        const front = parseLesson(
            'l/a.md',
            `---\ntechnique: "release"\ncheck: npm ci\nstatus: superseded\n---\n# T\n\ntext\n`
        );
        expect(front).toMatchObject({
            check: 'npm ci',
            techniques: ['release', 'a'],
            retired: 'superseded',
            content: 'text',
        });
        expect(parseLesson('l/bake-x.md', '<!-- note -->\n# T\n\ntext')).toMatchObject({
            techniques: ['bake'],
            occurrences: 1,
        });
        expect(parseLesson('l/empty.md', '# only a title\n')).toBeNull();
    });
});
