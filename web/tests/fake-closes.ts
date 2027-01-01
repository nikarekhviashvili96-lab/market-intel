// A made-up database for the tests of the newest close: it filters, orders and limits as the real one does, and counts its reads.
type Row = Record<string, unknown>;
export const db = { tables: {} as Record<string, Row[] | null>, reads: [] as string[] };

export const supabase = {
  schema: (schema: string) => ({
    from: (table: string) => {
      const wanted: ((row: Row) => boolean)[] = [];
      const order: [string, boolean][] = [];
      let most = Infinity;
      const found = () => {
        db.reads.push(`${schema}.${table}`);
        const rows = db.tables[`${schema}.${table}`];
        if (!rows) return { data: null, error: { message: "down" }, count: null };
        const fitting = rows.filter((row) => wanted.every((fits) => fits(row)));
        fitting.sort((a, b) => order.reduce((so, [column, up]) => so || (up ? 1 : -1) * String(a[column]).localeCompare(String(b[column])), 0));
        return { data: fitting.slice(0, most), error: null, count: fitting.length };
      };
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (wanted.push((row) => row[column] === value), query),
        neq: (column: string, value: unknown) => (wanted.push((row) => Number(row[column]) !== Number(value)), query),
        in: (column: string, values: unknown[]) => (wanted.push((row) => values.includes(row[column])), query),
        gte: (column: string, value: string) => (wanted.push((row) => String(row[column]) >= value), query),
        lt: (column: string, value: string) => (wanted.push((row) => String(row[column]) < value), query),
        order: (column: string, { ascending }: { ascending: boolean }) => (order.push([column, ascending]), query),
        limit: (n: number) => ((most = n), query),
        range: async () => found(),
        then: (done: (answer: ReturnType<typeof found>) => unknown) => Promise.resolve(found()).then(done),
      };
      return query;
    },
  }),
} as never;

