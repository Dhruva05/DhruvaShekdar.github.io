export function ResultsTableHint({ id }: { id: string }) {
  return (
    <p id={id} className="results-table__hint">
      Swipe or scroll horizontally to view all columns.
    </p>
  );
}
