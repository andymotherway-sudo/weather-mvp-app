import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

type DeskProduct = { text?: string | null; issuedAt?: string | null } | null | undefined;

export type ForecastersDeskDevelopment = {
  id: string;
  category: 'hazard' | 'precipitation' | 'wind' | 'sky' | 'temperature';
  headline: string;
  timing: string;
  localImpact: string;
  cause: string | null;
  sourceReference: { source: 'afd' | 'hwo'; section: string; text: string };
  icon: ComponentProps<typeof Ionicons>['name'];
  learnTopicId: string;
};

export type ForecastersDeskNarrative = {
  bigPicture: string | null;
  developments: ForecastersDeskDevelopment[];
  mechanisms: Array<{
    id: string;
    label: string;
    evidence: string;
    learnTopicId: string;
    sourceReference: { source: 'afd' | 'hwo'; section: string; text: string };
  }>;
  sourceRecords: Array<{ source: 'afd' | 'hwo'; section: string; text: string }>;
};

export function buildForecastersDeskNarrative(products: { afd?: DeskProduct; hwo?: DeskProduct }, options?: { nowMs?: number }): ForecastersDeskNarrative;
