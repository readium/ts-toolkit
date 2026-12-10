import { GuidedNavigationObject } from '../GuidedNavigation.ts';

// Table extension for Guided Navigation Objects.
// https://readium.org/guided-navigation/extensions/table

export const TABLE_COLSPAN = 'https://readium.org/guided-navigation/extensions/table#colspan';
export const TABLE_ROWSPAN = 'https://readium.org/guided-navigation/extensions/table#rowspan';

const spanningRoles = ['cell', 'columnheader', 'rowheader'];

function getSpan(object: GuidedNavigationObject, property: string): number | undefined {
  if (!spanningRoles.some(role => object.role?.has(role))) return;
  const value = object.otherProperties?.[property];
  return Number.isInteger(value) && value >= 1 ? value : undefined;
}

/** Number of columns spanned by a `cell`, `columnheader` or `rowheader`. */
export function getColspan(object: GuidedNavigationObject): number | undefined {
  return getSpan(object, TABLE_COLSPAN);
}

/** Number of rows spanned by a `cell`, `columnheader` or `rowheader`. */
export function getRowspan(object: GuidedNavigationObject): number | undefined {
  return getSpan(object, TABLE_ROWSPAN);
}
