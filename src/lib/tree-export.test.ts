import { describe, expect, it } from 'vitest';
import { treeExportFileName, treeExportScale } from './tree-export';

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

describe('treeExportScale', () => {
  it('renders ordinary trees at a crisp 3x pixel density', () => {
    expect(treeExportScale(800, 700)).toBe(3);
    expect(treeExportScale(1600, 1000)).toBe(3);
  });

  it('caps huge trees by both canvas dimension and total pixels', () => {
    const wide = treeExportScale(6000, 900);
    expect(wide).toBeLessThan(3);
    expect(6000 * wide).toBeLessThanOrEqual(8192);
    const huge = treeExportScale(3500, 2600);
    expect(huge).toBeLessThan(3);
    expect(Math.ceil(3500 * huge) * Math.ceil(2600 * huge)).toBeLessThanOrEqual(16_100_000);
    expect(treeExportScale(20000, 10000)).toBe(1);
  });
});
