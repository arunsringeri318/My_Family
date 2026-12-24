import { describe, expect, it } from 'vitest';
import { treeExportFileName } from './tree-export';

describe('treeExportFileName', () => {
  it('turns a family name into a safe PNG filename', () => {
    expect(treeExportFileName('My Family')).toBe('my-family-tree.png');
    expect(treeExportFileName('  Sringeri / Family  ')).toBe('sringeri-family-tree.png');
    expect(treeExportFileName('Family')).toBe('family-tree.png');
  });

  it('falls back safely when the name has no Latin letters or digits', () => {
    expect(treeExportFileName('   ')).toBe('family-tree.png');
    expect(treeExportFileName('ಕುಟುಂಬ')).toBe('family-tree.png');
  });
});
