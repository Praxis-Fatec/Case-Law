import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from '@phosphor-icons/react';

import {
  getUsage,
  isPeriod,
  OPERATION_LABELS,
  UsageError,
  type Consumption,
  type PersonUsage,
} from '../api/usage';
import UsageOperationsTable from '../components/UsageOperationsTable';
import {
  currentPeriod,
  formatOperations,
  formatPeriod,
  formatUnits,
  operationsPhrase,
} from '../components/usageFormat';
import { useCurrentPerson } from '../session/sessionContext';

export const USAGE_PATH = '/consumo';

const ONLY_MANAGERS = 'Só um gerente vê o consumo do escritório.';
const UNAVAILABLE = 'Não foi possível carregar o consumo do período.';

type Answer =
  | { period: string; status: 'loaded'; consumption: Consumption }
  | { period: string; status: 'failed'; message: string };

function PersonSplit({ person }: { person: PersonUsage }) {
  return (
    <ul className="usage__split">
      {person.byOperation.map((row) => (
        <li key={row.operation}>
          <span className="usage__split-label">{OPERATION_LABELS[row.operation]}</span>
          <span className="usage__split-value">
            {operationsPhrase(row.operations)} · {formatUnits(row.units)} unidades
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function UsagePage() {
  const navigate = useNavigate();
  const person = useCurrentPerson();
  const manager = person?.role === 'gerente';
  const [period, setPeriod] = useState(() => currentPeriod());
  const [answer, setAnswer] = useState<Answer | null>(null);
  const chosen = isPeriod(period);
  const settled = answer?.period === period ? answer : null;
  const consumption = settled?.status === 'loaded' ? settled.consumption : null;
  const failure = settled?.status === 'failed' ? settled.message : null;

  useEffect(() => {
    if (!manager || !isPeriod(period)) {
      return;
    }

    const controller = new AbortController();

    getUsage(period, { signal: controller.signal }).then(
      (consumed) => {
        if (!controller.signal.aborted) {
          setAnswer({ period, status: 'loaded', consumption: consumed });
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setAnswer({
            period,
            status: 'failed',
            message: error instanceof UsageError ? error.message : UNAVAILABLE,
          });
        }
      },
    );

    return () => controller.abort();
  }, [manager, period]);

  const label = formatPeriod(period);

  return (
    <main className="team usage">
      <header className="team__header">
        <button type="button" className="coverage-back" onClick={() => navigate('/')}>
          <ArrowLeft size={13} aria-hidden="true" />
          Voltar à pesquisa
        </button>

        <h1 className="team__title">Consumo por usuário</h1>
        <p className="team__lead">
          Quanto o escritório consumiu em um mês: no total, por operação e por pessoa. O mês fecha
          no horário de São Paulo. Quem não registrou nenhuma operação no período não entra na lista
          — a conta continua existindo.
        </p>
      </header>

      <section className="usage__period" aria-labelledby="periodo">
        <h2 id="periodo" className="team__section-title">
          Período
        </h2>

        <label className="team__field usage__month">
          <span>Mês de referência</span>
          <input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} />
          <small>Um mês sem movimento responde zero: é um mês parado, não uma falha.</small>
        </label>
      </section>

      {!manager && (
        <p className="team__feedback team__feedback--failed" role="alert">
          {ONLY_MANAGERS}
        </p>
      )}

      {manager && !chosen && <p className="team__state">Escolha um mês para ver o consumo.</p>}

      {failure && (
        <p className="team__feedback team__feedback--failed" role="alert">
          {failure}
        </p>
      )}

      {manager && chosen && consumption === null && !failure && (
        <p className="team__state" role="status">
          Carregando o consumo…
        </p>
      )}

      {consumption !== null && !failure && (
        <>
          <section aria-labelledby="total-do-periodo">
            <h2 id="total-do-periodo" className="team__section-title">
              Total de {label}
            </h2>

            <dl className="usage__figures">
              <div className="usage__figure">
                <dt>Operações faturáveis</dt>
                <dd>{formatOperations(consumption.operations)}</dd>
              </div>
              <div className="usage__figure">
                <dt>Unidades faturáveis</dt>
                <dd>{formatUnits(consumption.units)}</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="por-operacao">
            <h2 id="por-operacao" className="team__section-title">
              Por operação
            </h2>

            <UsageOperationsTable
              caption={`Consumo por operação em ${label}`}
              totals={consumption.byOperation}
            />
          </section>

          <section className="team__list-area" aria-labelledby="por-usuario">
            <h2 id="por-usuario" className="team__section-title">
              Por usuário
            </h2>

            {consumption.byUser.length === 0 ? (
              <p className="team__state">
                Nenhuma conta registrou operações em {label}. Quem não usou a ferramenta no mês não
                aparece aqui; a conta continua existindo.
              </p>
            ) : (
              <ul className="team__list">
                {consumption.byUser.map((row) => (
                  <li key={row.id} className="team__person usage__person">
                    <div className="team__who">
                      <p className="team__name">{row.name}</p>
                      <p className="team__contact">{row.email}</p>
                      <PersonSplit person={row} />
                    </div>

                    <p className="usage__person-total">
                      <span className="usage__person-operations">
                        {operationsPhrase(row.operations)}
                      </span>
                      <span>{formatUnits(row.units)} unidades</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
