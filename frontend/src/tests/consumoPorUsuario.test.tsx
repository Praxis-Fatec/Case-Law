import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { rememberSession } from '../api/token';
import AppHeader from '../components/AppHeader';
import { currentPeriod } from '../components/usageFormat';
import UsagePage, { USAGE_PATH } from '../pages/UsagePage';
import { SessionContext, type Session } from '../session/sessionContext';
import { renderApp, SIGNED_IN } from './renderApp';

vi.mock('../api/client', async () => {
  const real = await vi.importActual<typeof import('../api/client')>('../api/client');
  return { ...real, apiBaseUrl: 'http://localhost:8000', assertApiConfiguration: () => undefined };
});

const ANA = {
  id: '7c3f1f0e-2a5b-4c9d-8e1f-6b2d9a4c7e35',
  name: 'Ana Almeida Costa',
  email: 'ana@almeidacosta.com.br',
  operations: 1402,
  units: 1425.5,
  by_operation: [
    { operation: 'busca', operations: 1390, units: 1390 },
    { operation: 'exportacao', operations: 12, units: 35.5 },
  ],
};

const BRUNO = {
  id: 'b0b0b0b0-0000-4000-8000-000000000002',
  name: 'Bruno Dias',
  email: 'bruno@almeidacosta.com.br',
  operations: 30,
  units: 30,
  by_operation: [{ operation: 'busca', operations: 30, units: 30 }],
};

const NOVEMBER = {
  period: '2026-11',
  operations: 1432,
  units: 1455.5,
  by_operation: [
    { operation: 'busca', operations: 1420, units: 1420 },
    { operation: 'exportacao', operations: 12, units: 35.5 },
    { operation: 'tese', operations: 0, units: 0 },
  ],
  by_user: [ANA, BRUNO],
};

const OCTOBER = {
  period: '2026-10',
  operations: 0,
  units: 0,
  by_operation: [
    { operation: 'busca', operations: 0, units: 0 },
    { operation: 'exportacao', operations: 0, units: 0 },
    { operation: 'tese', operations: 0, units: 0 },
  ],
  by_user: [],
};

function answering(body: unknown, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

function answeringEachPeriod(bodies: Record<string, unknown>) {
  return vi.fn().mockImplementation((url: URL) => {
    const period = new URL(String(url)).searchParams.get('period') ?? '';
    return Promise.resolve({ ok: true, status: 200, json: async () => bodies[period] ?? OCTOBER });
  });
}

function session(role: 'gerente' | 'usuario'): Session {
  return {
    status: 'signed in',
    person: { ...SIGNED_IN, role },
    signIn: async () => undefined,
    signOut: () => undefined,
  };
}

function usagePage(role: 'gerente' | 'usuario' = 'gerente') {
  return render(
    <MemoryRouter>
      <SessionContext.Provider value={session(role)}>
        <UsagePage />
      </SessionContext.Provider>
    </MemoryRouter>,
  );
}

const askedPeriods = (fetch: ReturnType<typeof vi.fn>) =>
  fetch.mock.calls
    .map((call) => String(call[0]))
    .filter((address) => address.includes('/usage'))
    .map((address) => new URL(address).searchParams.get('period'));

beforeEach(() => {
  rememberSession('um-token');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-18T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
  rememberSession(null);
  vi.unstubAllGlobals();
});

describe('o mês que a tela pede', () => {
  it('começa no mês corrente, no fuso de São Paulo', async () => {
    const fetch = answering(NOVEMBER);
    vi.stubGlobal('fetch', fetch);
    usagePage();

    await waitFor(() => expect(askedPeriods(fetch)).toEqual(['2026-11']));
    expect(screen.getByLabelText(/Mês de referência/)).toHaveValue('2026-11');
  });

  it('a virada do mês é a de São Paulo, não a do UTC', () => {
    vi.setSystemTime(new Date('2026-12-01T01:30:00Z'));

    expect(currentPeriod()).toBe('2026-11');
  });

  it('troca o mês e pede o consumo de novo', async () => {
    const fetch = answeringEachPeriod({ '2026-11': NOVEMBER, '2026-10': OCTOBER });
    vi.stubGlobal('fetch', fetch);
    usagePage();

    await screen.findByText('Total de novembro de 2026');
    fireEvent.change(screen.getByLabelText(/Mês de referência/), {
      target: { value: '2026-10' },
    });

    expect(await screen.findByText('Total de outubro de 2026')).toBeInTheDocument();
    expect(askedPeriods(fetch)).toEqual(['2026-11', '2026-10']);
  });
});

describe('o total do período', () => {
  it('mostra as operações e as unidades do mês', async () => {
    vi.stubGlobal('fetch', answering(NOVEMBER));
    usagePage();

    const total = (await screen.findByText('Total de novembro de 2026')).closest('section')!;

    expect(within(total).getByText('Operações faturáveis')).toBeInTheDocument();
    expect(within(total).getByText('1.432')).toBeInTheDocument();
    expect(within(total).getByText('Unidades faturáveis')).toBeInTheDocument();
    expect(within(total).getByText('1.455,5')).toBeInTheDocument();
  });

  it('mantém a operação que ninguém usou, com zero', async () => {
    vi.stubGlobal('fetch', answering(NOVEMBER));
    usagePage();

    const tabela = (await screen.findByText('Por operação')).closest('section')!;
    const linha = (operacao: string) => within(tabela).getByText(operacao).closest('tr')!;

    expect(within(linha('Teses lidas pelo modelo')).getAllByText('0')).toHaveLength(2);
    expect(linha('Pesquisas')).toHaveTextContent('1.420');
    expect(linha('Exportações em PDF')).toHaveTextContent('35,5');
  });
});

describe('o consumo de cada usuário', () => {
  it('mostra quem consumiu, quanto, e a divisão por operação', async () => {
    vi.stubGlobal('fetch', answering(NOVEMBER));
    usagePage();

    const ana = (await screen.findByText('Ana Almeida Costa')).closest('li')!;

    expect(within(ana).getByText('ana@almeidacosta.com.br')).toBeInTheDocument();
    expect(within(ana).getByText('1.402 operações')).toBeInTheDocument();
    expect(within(ana).getByText('1.425,5 unidades')).toBeInTheDocument();
    expect(within(ana).getByText('1.390 operações · 1.390 unidades')).toBeInTheDocument();
    expect(within(ana).getByText('12 operações · 35,5 unidades')).toBeInTheDocument();
    expect(within(ana).queryByText('Teses lidas pelo modelo')).not.toBeInTheDocument();

    const bruno = screen.getByText('Bruno Dias').closest('li')!;

    expect(within(bruno).getByText('30 operações')).toBeInTheDocument();
    expect(within(bruno).getByText('30 unidades')).toBeInTheDocument();
  });

  it('um mês parado responde zero e diz que ninguém some da equipe', async () => {
    vi.stubGlobal('fetch', answering(OCTOBER));
    usagePage();
    fireEvent.change(await screen.findByLabelText(/Mês de referência/), {
      target: { value: '2026-10' },
    });

    expect(await screen.findByText('Total de outubro de 2026')).toBeInTheDocument();
    expect(
      screen.getByText(/Nenhuma conta registrou operações em outubro de 2026/),
    ).toHaveTextContent('a conta continua existindo');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('diz quando o consumo não pôde ser carregado', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    usagePage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível falar');
    expect(screen.queryByText(/Total de/)).not.toBeInTheDocument();
  });
});

describe('o consumo é só do gerente', () => {
  it('não pede o consumo para quem não é gerente', () => {
    const fetch = answering(NOVEMBER);
    vi.stubGlobal('fetch', fetch);
    usagePage('usuario');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Só um gerente vê o consumo do escritório.',
    );
    expect(askedPeriods(fetch)).toEqual([]);
  });

  it('não entrega a tela a quem digita o endereço', async () => {
    const fetch = answering(NOVEMBER);
    vi.stubGlobal('fetch', fetch);
    renderApp(USAGE_PATH, [], false, { ...SIGNED_IN, role: 'usuario' });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Só um gerente vê o consumo do escritório.',
    );
    expect(screen.queryByText('Por usuário')).not.toBeInTheDocument();
    expect(askedPeriods(fetch)).toEqual([]);
  });

  it('a barra leva o gerente ao consumo, e só o gerente', () => {
    const bar = (role: 'gerente' | 'usuario') =>
      render(
        <MemoryRouter>
          <SessionContext.Provider value={session(role)}>
            <AppHeader />
          </SessionContext.Provider>
        </MemoryRouter>,
      );

    const gerente = bar('gerente');
    fireEvent.click(screen.getByRole('button', { name: /Abrir menu de/ }));
    expect(screen.getByRole('link', { name: /Consumo/ })).toHaveAttribute('href', USAGE_PATH);
    gerente.unmount();

    bar('usuario');
    fireEvent.click(screen.getByRole('button', { name: /Abrir menu de/ }));
    expect(screen.queryByRole('link', { name: /Consumo/ })).not.toBeInTheDocument();
  });
});
