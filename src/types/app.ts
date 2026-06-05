// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Fragen {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    titel?: string;
    fragetyp?: LookupValue;
    session?: string;
    aktiv?: boolean;
    option_text?: string;
  };
}

export interface Antworten {
  record_id: string;
  createdat: string;
  updatedat: string | null;
  fields: {
    frage?: string; // applookup -> URL zu 'Fragen' Record
    auswahl?: string;
    freitext?: string;
    eingabe_zeitpunkt?: string; // Format: YYYY-MM-DD oder ISO String
  };
}

export const APP_IDS = {
  FRAGEN: '6a22968f046af89782c2a94a',
  ANTWORTEN: '6a2296af607cc9f81bc5785d',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'fragen': {
    fragetyp: [{ key: "multiple_choice", label: "Multiple-Choice" }, { key: "freitext_wortwolke", label: "Freitext (Wortwolke)" }, { key: "single_choice", label: "Single-Choice" }],
  },
};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'fragen': {
    'titel': 'string/text',
    'fragetyp': 'lookup/radio',
    'session': 'string/text',
    'aktiv': 'bool',
    'option_text': 'string/text',
  },
  'antworten': {
    'frage': 'applookup/select',
    'auswahl': 'multipleapplookup/select',
    'freitext': 'string/textarea',
    'eingabe_zeitpunkt': 'date/datetimeminute',
  },
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateFragen = StripLookup<Fragen['fields']>;
export type CreateAntworten = StripLookup<Antworten['fields']>;