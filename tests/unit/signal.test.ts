import { describe, expect, it } from 'vitest';
import { presentableAsNews, signalLabel, type SignalItem } from '../../src/domain/signal';

const base: SignalItem = {
  id: 's1',
  kind: 'report',
  title: 'Fähre fährt am Sonntag nach Winterfahrplan',
  summary: 'Beispieltext',
  sources: [{ name: 'Beispielquelle' }],
  status: 'published',
  authorId: 'a',
  reviewerId: 'b',
  publishedAt: 0,
  fictional: false,
};

describe('Signal rules (prepared for a later version)', () => {
  it('fictional items are never presented as news and always labelled', () => {
    const f = { ...base, fictional: true };
    expect(presentableAsNews(f)).toBe(false);
    expect(signalLabel(f)).toMatch(/Fiktiv/);
  });
  it('needs a second person to approve (four eyes)', () => {
    expect(presentableAsNews({ ...base, reviewerId: undefined })).toBe(false);
    expect(presentableAsNews({ ...base, reviewerId: 'a' })).toBe(false);
    expect(presentableAsNews(base)).toBe(true);
  });
  it('reports need a named source; drafts and retracted items are not news', () => {
    expect(presentableAsNews({ ...base, sources: [] })).toBe(false);
    expect(presentableAsNews({ ...base, status: 'draft' })).toBe(false);
    expect(presentableAsNews({ ...base, status: 'retracted' })).toBe(false);
    expect(signalLabel({ ...base, status: 'corrected' })).toBe('Korrigiert');
  });
});
