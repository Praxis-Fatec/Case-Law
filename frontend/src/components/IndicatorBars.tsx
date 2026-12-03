import { formatCount } from './coverageFormat';

export default function IndicatorBars({
  rows,
  disabled = false,
}: {
  rows: {
    key: string;
    label: string;
    count: number | null;
    onSelect?: () => void;
    accessibleLabel?: string;
  }[];
  disabled?: boolean;
}) {
  const maximum = Math.max(1, ...rows.map((row) => row.count ?? 0));
  return (
    <div className="indicator-bars">
      {rows.map((row) => {
        const Row = row.onSelect ? 'button' : 'div';
        return (
          <Row
            key={row.key}
            type={row.onSelect ? 'button' : undefined}
            className="indicator-bars__row"
            onClick={row.onSelect}
            disabled={row.onSelect ? disabled || row.count === null : undefined}
            aria-label={row.accessibleLabel}
          >
            <span>{row.label}</span>
            <span className="indicator-bars__track" aria-hidden="true">
              <span style={{ width: `${((row.count ?? 0) / maximum) * 100}%` }} />
            </span>
            <strong>{row.count === null ? 'Não informado' : formatCount(row.count)}</strong>
          </Row>
        );
      })}
    </div>
  );
}
