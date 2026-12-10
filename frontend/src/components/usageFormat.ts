const OPERATIONS = new Intl.NumberFormat('pt-BR');

const UNITS = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const MONTH = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
});

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export const formatOperations = (value: number): string => OPERATIONS.format(value);

export const formatUnits = (value: number): string => UNITS.format(value);

export function currentPeriod(moment: Date = new Date()): string {
  const parts = MONTH.formatToParts(moment);
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';

  return `${year}-${month}`;
}

export function formatPeriod(period: string): string {
  const [year, month] = period.split('-');
  const name = MONTH_NAMES[Number(month) - 1];

  return name && year ? `${name} de ${year}` : period;
}

export function operationsPhrase(value: number): string {
  return value === 1 ? '1 operação' : `${formatOperations(value)} operações`;
}
