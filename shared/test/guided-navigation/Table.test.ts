import { GuidedNavigationObject } from '../../src/publication/GuidedNavigation';
import { TABLE_COLSPAN, TABLE_ROWSPAN, getColspan, getRowspan } from '../../src/publication/guided-navigation/Table';

describe('Guided Navigation table extension', () => {
  it('reads colspan and rowspan on cells and headers', () => {
    const cell = GuidedNavigationObject.deserialize({ role: ['cell'], text: 'A', [TABLE_COLSPAN]: 3 })!;
    const header = GuidedNavigationObject.deserialize({ role: ['rowheader'], text: 'B', [TABLE_ROWSPAN]: 2 })!;
    expect(getColspan(cell)).toBe(3);
    expect(getRowspan(cell)).toBeUndefined();
    expect(getRowspan(header)).toBe(2);
  });

  it('ignores spans on other roles', () => {
    const row = GuidedNavigationObject.deserialize({ role: ['row'], text: 'A', [TABLE_COLSPAN]: 3 })!;
    expect(getColspan(row)).toBeUndefined();
  });

  it('ignores spans that are not integers of at least 1', () => {
    for (const value of [0, 1.5, '2', -1]) {
      const cell = GuidedNavigationObject.deserialize({ role: ['cell'], text: 'A', [TABLE_COLSPAN]: value })!;
      expect(getColspan(cell)).toBeUndefined();
    }
  });
});
