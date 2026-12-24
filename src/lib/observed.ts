import type { Trade } from './types'

export const OBSERVED_REASONS = ['Setup sans contexte', 'Contexte sans setup', 'Code-barre', 'Pas devant l’écran', 'Hésitation', 'Autre']

/** Les vrais trades : une observation non prise n'entre dans aucune stat. */
export const taken = (trades: Trade[]) => trades.filter(t => !t.observed)
export const onlyObserved = (trades: Trade[]) => trades.filter(t => t.observed)
