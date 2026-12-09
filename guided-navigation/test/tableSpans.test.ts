import { parseMarkup } from "../src/converter.ts";
import { TABLE_COLSPAN, TABLE_ROWSPAN } from "@readium/shared";

// The first cell's serialized spans.
function spans(html: string): { colspan?: number; rowspan?: number } {
  const cells: any[] = [];
  const walk = (o: any) => {
    if (o.role?.some((r: string) => ["cell", "columnheader", "rowheader"].includes(r))) cells.push(o);
    o.children?.forEach(walk);
  };
  parseMarkup(html).forEach((o) => walk(o.serialize()));
  return { colspan: cells[0]?.[TABLE_COLSPAN], rowspan: cells[0]?.[TABLE_ROWSPAN] };
}

const td = (attributes: string) => `<table><tr><td ${attributes}>A</td><td>B</td></tr><tr><td>C</td></tr><tr><td>D</td></tr></table>`;

test("span values follow HTML's rules for parsing non-negative integers", () => {
  expect(spans(td('colspan="+2"'))).toEqual({ colspan: 2 });
  expect(spans(td('colspan=" 2px"'))).toEqual({ colspan: 2 });
  expect(spans(td('colspan="-2"'))).toEqual({});
  expect(spans(td('colspan="two"'))).toEqual({});
  expect(spans(td('colspan="1"'))).toEqual({});
});

test("a colspan of 0 is 1, and HTML spans are clamped", () => {
  expect(spans(td('colspan="0"'))).toEqual({});
  expect(spans(td('colspan="5000"'))).toEqual({ colspan: 1000 });
  expect(spans(td('rowspan="70000"'))).toEqual({ rowspan: 65534 });
});

test("a rowspan of 0 spans the rest of its own row group only", () => {
  expect(spans(td('rowspan="0"'))).toEqual({ rowspan: 3 });
  expect(spans(td('rowspan="-0"'))).toEqual({ rowspan: 3 });
  const html = `<table><thead><tr><th scope="col" rowspan="0">A</th></tr><tr><th scope="col">B</th></tr></thead>
    <tbody><tr><td>C</td></tr><tr><td>D</td></tr><tr><td>E</td></tr></tbody></table>`;
  expect(spans(html)).toEqual({ rowspan: 2 });
});

test("a rowspan of 0 doesn't count the rows of a nested table", () => {
  const html = `<table><tr><td rowspan="0">A</td><td><table><tr><td>x</td></tr><tr><td>y</td></tr></table></td></tr><tr><td>B</td></tr></table>`;
  expect(spans(html)).toEqual({ rowspan: 2 });
});

test("an aria-rowspan of 0 spans the rest of its ARIA row group", () => {
  const html = `<div role="table">
    <div role="rowgroup"><div role="row"><div role="columnheader" aria-rowspan="0">A</div></div><div role="row"><div role="columnheader">B</div></div></div>
    <div role="rowgroup"><div role="row"><div role="cell">C</div></div><div role="row"><div role="cell">D</div></div><div role="row"><div role="cell">E</div></div></div>
  </div>`;
  expect(spans(html)).toEqual({ rowspan: 2 });
});

test("a <td>'s span comes from colspan, not aria-colspan", () => {
  expect(spans(td('aria-colspan="3"'))).toEqual({});
});

test("only the first recognized ARIA role makes a row group", () => {
  const html = `<div role="table">
    <div role="presentation rowgroup"><div role="row"><div role="rowheader" aria-rowspan="0">A</div></div><div role="row"><div role="cell">B</div></div></div>
    <div role="row"><div role="cell">C</div></div>
  </div>`;
  expect(spans(html)).toEqual({ rowspan: 3 });
});
