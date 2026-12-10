import { apiBaseUrl, assertApiConfiguration } from './client';
import { apiHeaders } from './token';

export type BillableOperation = 'busca' | 'exportacao' | 'tese';

export const BILLABLE_OPERATIONS: readonly BillableOperation[] = ['busca', 'exportacao', 'tese'];

export const OPERATION_LABELS: Record<BillableOperation, string> = {
  busca: 'Pesquisas',
  exportacao: 'Exportações em PDF',
  tese: 'Teses lidas pelo modelo',
};

export const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const isPeriod = (value: string): boolean => PERIOD_PATTERN.test(value);

export type OperationTotal = {
  operation: BillableOperation;
  operations: number;
  units: number;
};

export type PersonUsage = {
  id: string;
  name: string;
  email: string;
  operations: number;
  units: number;
  byOperation: OperationTotal[];
};

export type Consumption = {
  period: string;
  operations: number;
  units: number;
  byOperation: OperationTotal[];
  byUser: PersonUsage[];
};

export class UsageError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'UsageError';
    this.status = status;
  }
}

const UNREACHABLE = 'Não foi possível falar com o servidor. Verifique a conexão.';
const REFUSED = 'Só um gerente vê o consumo do escritório.';
const UNAVAILABLE = 'Não foi possível carregar o consumo do período.';

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

const amount = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const isOperation = (value: unknown): value is BillableOperation =>
  typeof value === 'string' && value in OPERATION_LABELS;

const position = (operation: BillableOperation) => BILLABLE_OPERATIONS.indexOf(operation);

function readTotals(value: unknown): OperationTotal[] {
  const rows = Array.isArray(value) ? value : [];
  const counted = new Map<BillableOperation, OperationTotal>();

  for (const item of rows) {
    const row = (item ?? {}) as Record<string, unknown>;

    if (isOperation(row.operation)) {
      counted.set(row.operation, {
        operation: row.operation,
        operations: Math.trunc(amount(row.operations)),
        units: amount(row.units),
      });
    }
  }

  return [...counted.values()].sort(
    (one, other) => position(one.operation) - position(other.operation),
  );
}

function readEveryTotal(value: unknown): OperationTotal[] {
  const counted = new Map(readTotals(value).map((row) => [row.operation, row]));

  return BILLABLE_OPERATIONS.map(
    (operation) => counted.get(operation) ?? { operation, operations: 0, units: 0 },
  );
}

function readPerson(value: unknown): PersonUsage | null {
  const row = (value ?? {}) as Record<string, unknown>;
  const id = text(row.id);

  if (!id) {
    return null;
  }

  return {
    id,
    name: text(row.name) ?? 'Conta sem nome',
    email: text(row.email) ?? '',
    operations: Math.trunc(amount(row.operations)),
    units: amount(row.units),
    byOperation: readTotals(row.by_operation),
  };
}

export function readConsumption(period: string, body: unknown): Consumption {
  const raw = (body ?? {}) as Record<string, unknown>;
  const people = Array.isArray(raw.by_user) ? raw.by_user : [];

  return {
    period: text(raw.period) ?? period,
    operations: Math.trunc(amount(raw.operations)),
    units: amount(raw.units),
    byOperation: readEveryTotal(raw.by_operation),
    byUser: people.map(readPerson).filter((row): row is PersonUsage => row !== null),
  };
}

async function detailOf(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as Record<string, unknown>;
    return text(body.detail) ?? fallback;
  } catch {
    return fallback;
  }
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  assertApiConfiguration();

  try {
    return await fetch(new URL(`${apiBaseUrl}${path}`, window.location.origin), {
      ...init,
      headers: apiHeaders(),
    });
  } catch {
    throw new UsageError(0, UNREACHABLE);
  }
}

export async function getUsage(
  period: string,
  options: { signal?: AbortSignal } = {},
): Promise<Consumption> {
  const response = await call(`/usage?period=${encodeURIComponent(period)}`, {
    signal: options.signal,
  });

  if (!response.ok) {
    throw new UsageError(
      response.status,
      response.status === 403 ? REFUSED : await detailOf(response, UNAVAILABLE),
    );
  }

  return readConsumption(period, await response.json());
}
