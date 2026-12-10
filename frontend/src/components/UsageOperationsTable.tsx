import { OPERATION_LABELS, type OperationTotal } from '../api/usage';
import { formatOperations, formatUnits } from './usageFormat';

const COLUMNS = ['Operação', 'Operações', 'Unidades'];

function UsageOperationsTable({ caption, totals }: { caption: string; totals: OperationTotal[] }) {
  return (
    <div className="usage-operations">
      <table className="usage-operations__table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {totals.map((row) => (
            <tr key={row.operation}>
              <th scope="row" className="usage-operations__operation">
                {OPERATION_LABELS[row.operation]}
              </th>
              <td>{formatOperations(row.operations)}</td>
              <td>{formatUnits(row.units)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default UsageOperationsTable;
