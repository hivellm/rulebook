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
        ['errou a tabela de novo, precisa reforcar o aprendizado', 'asked'],
        ['pq o titulo mudou ? eu nao mandei mexer nele', 'correction'],
        ['o logo no rodape ficou bem deformado', 'correction'],
        ['não gostei da capa', 'correction'],
        ['a legenda n ficou boa no grafico', 'correction'],
        ['o botao ainda ta flutuando', 'correction'],
        ['this is wrong, I already told you', 'correction'],
        ['o relatorio saiu com uns erros', 'correction'],
        ['a lentidao ainda continua', 'correction'],
        ['esse script gastou todos os creditos', 'correction'],
        ['esse texto n e pros clientes', 'correction'],
        ['a pagina ta totalmente branca', 'correction'],
        ['quais sao os maiores problemas ?', null],
        ['ficou excelente, eu so trocaria a fonte q ta muito estranha', 'correction'],
        ['o menu nao abre certo', 'correction'],
        ['esse fundo ta muiso claro', 'correction'],
        ['ainda tem uns errinhos no rodape', 'correction'],
        ['o icone ta sem volume, com uma sombra estranha', 'correction'],
        ['tem distorcoes na imagem do topo', 'correction'],
        ['erro no cabecalho', 'correction'],
        ['esse filtro n faz nenhum sentido, parece gambiarra', 'correction'],
        ['a pagina de contato vc esqueceu', 'correction'],
        ['nao faz sentido mais manter esse relatorio', null],
        ['esse resumo n ta nem perto do modelo', 'correction'],
        ['a tabela de precos ta mal formatada', 'correction'],
        ['vc n ta salvando as datas', 'correction'],
        ['exagerou nas cores do painel', 'correction'],
        ['as margens tao pessimas', 'correction'],
        ['faz uma capa mais alegre neh', 'correction'],
        ['tem q detalhar o indice', 'correction'],
        ['alguns botoes estao atras do menu erradamente', 'correction'],
        ['isso poderia ta num unico arquivo', 'correction'],
        ['o build ta parado pq ?', 'correction'],
        ['sempre q eu pedir relatorio e pra gerar em pdf', 'rule'],
        ['fala em pt-br, isso e uma diretiva', 'rule'],
        ['bota isso como uma regra pros proximos ser assim', 'rule'],
        ['never push without asking', 'rule'],
        ['uma regra q quero ver seguida: relatorio com data no nome', 'rule'],
        ['o aviso foi criado mas nao aparece em nenhuma tela', 'correction'],
        ['uma coisa q vc tem q comecar a fazer e revisar o texto', 'rule'],
        ['o relatorio nunca foi enviado', null],
        ['parece q as tasks nunca acaba', null],
        ['it never worked', null],
        ['essa lista de tarefas n acaba nunca ?', null],
        ['se n me engano ja foi enviado', null],
        ['achei o texto da capa fraco', 'correction'],
        ['a margem ficou larga demais', 'correction'],
        ['o rodape ta destoando das outras paginas', 'correction'],
        ['essa fonte ta meio fora do padrao nao ?', 'correction'],
        ['esse resumo ta surreal de bom', 'accepted'],
        ['tem arquivo demais nessa pasta ?', null],
        ['melhorou um pouco mas nao resolveu', 'correction'],
        ['essa planilha ta foda de entender', null],
        ['essa capa ta foda', 'accepted'],
        ['desse jeito ta foda, a pagina recarrega toda hora', 'correction'],
        ['ja gastou mais uma conta hoje', 'correction'],
        ['ficou muito bom, faz os outros', 'accepted'],
        ['essa capa ficou incrivel', 'accepted'],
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
