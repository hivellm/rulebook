import type { AgentState } from '../types'

export interface Words extends Readonly<Record<AgentState, string>> {
  readonly done: string
  readonly waitsForYou: string
  readonly agents: string
  readonly noAgent: string
  readonly silent: string
  readonly underWay: string
  readonly toDo: string
  readonly more: string
  readonly less: string
  readonly lastDone: string
  readonly justNow: string
  readonly noJournal: string
  readonly opened: string
}

const EN: Words = {
  working: 'working',
  waiting: 'waiting for a process',
  finished: 'finished',
  failed: 'stopped',
  done: 'Done',
  waitsForYou: 'Waiting for you',
  agents: 'Agents',
  noAgent: 'No agent at work.',
  silent: 'nothing done for',
  underWay: 'Under way',
  toDo: 'To do, nobody on it yet',
  more: 'Show the other',
  less: 'Show less',
  lastDone: 'Done last',
  justNow: 'just now',
  noJournal: 'The list appears after your first message.',
  opened: 'Panel opened.',
}

const PT: Words = {
  working: 'trabalhando',
  waiting: 'esperando um processo',
  finished: 'terminou',
  failed: 'parou',
  done: 'Feito',
  waitsForYou: 'Esperando você',
  agents: 'Agentes',
  noAgent: 'Nenhum agente trabalhando.',
  silent: 'sem ação há',
  underWay: 'Em andamento',
  toDo: 'Na fila, ninguém ainda',
  more: 'Mostrar os outros',
  less: 'Mostrar menos',
  lastDone: 'Feito por último',
  justNow: 'agora há pouco',
  noJournal: 'A lista aparece depois da sua primeira mensagem.',
  opened: 'Painel aberto.',
}

/** The language of the computer, as Rulebook noted it; English where there is no translation. */
export const wordsFor = (locale: string | undefined): Words =>
  locale?.toLowerCase().startsWith('pt') ? PT : EN
