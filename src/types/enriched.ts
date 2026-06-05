import type { Antworten } from './app';

export type EnrichedAntworten = Antworten & {
  frageName: string;
  auswahlName: string;
};
