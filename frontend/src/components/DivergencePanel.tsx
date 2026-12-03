import { ArrowRight, Info, WarningCircle } from '@phosphor-icons/react';
import type {
  DivergenceCounts,
  DivergencePair,
  DivergencePanelNumbers,
  DivergenceSample,
} from '../api/divergence';
import { DIVERGENCE_REASONS, type DivergenceState } from './divergenceFormat';
import { formatCount } from './coverageFormat';
import { percent } from './outcomeFormat';
import IndicatorBars from './IndicatorBars';
import { useId, useState } from 'react';

const outcomes: [keyof DivergenceCounts, string][] = [
  ['denied', 'Negado'],
  ['granted', 'Provido'],
  ['partially_granted', 'Parcialmente provido'],
];
const pValue = (value: number) =>
  value === 0
    ? '< 1e-300'
    : value < 0.001
      ? value.toExponential(2)
      : value.toLocaleString('pt-BR', { maximumSignificantDigits: 4 });

export type DivergenceSelection = {
  court: string;
  panel: string;
  classCode: number;
  count: number;
};

function PanelCard({
  panel,
  minimum,
  onSelect,
  disabled,
}: {
  panel: DivergencePanelNumbers;
  minimum: number;
  onSelect?: (selection: DivergenceSelection) => void;
  disabled?: boolean;
}) {
  const identified = Boolean(panel.panel?.trim()) && panel.class_code !== null;
  return (
    <article
      className="divergence__panel"
      aria-label={`${panel.panel ?? 'Órgão não informado'} — ${panel.court}`}
    >
      <h4>
        {identified && onSelect ? (
          <button
            type="button"
            className="divergence__open"
            disabled={disabled}
            data-indicator-focus={JSON.stringify([
              'divergence',
              panel.court,
              panel.panel,
              panel.class_code,
            ])}
            aria-haspopup="dialog"
            aria-label={`Consultar decisões da turma ${panel.panel} no ${panel.court}, classe CNJ ${panel.class_code}: ${formatCount(panel.documents)} decisões`}
            onClick={() =>
              onSelect({
                court: panel.court,
                panel: panel.panel!,
                classCode: panel.class_code!,
                count: panel.documents,
              })
            }
          >
            <span>{panel.panel}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        ) : (
          (panel.panel ?? 'Órgão julgador não informado')
        )}
      </h4>
      {!identified && (
        <p className="divergence__muted">
          Acesso ao recorte da turma indisponível: órgão julgador ou classe processual não
          informado.
        </p>
      )}
      <p className="divergence__count">
        <strong>{formatCount(panel.documents)}</strong> decisões no recorte
      </p>
      <div className="divergence__bars">
        <IndicatorBars
          rows={[
            ...outcomes.map(([key, label]) => ({
              key,
              label,
              count: panel.outcomes[key],
            })),
            { key: 'unknown', label: 'Resultado não classificado', count: panel.unknown_documents },
          ]}
        />
      </div>
      <p>
        {formatCount(panel.processes)} processos identificados, antes das exclusões de cada par.
      </p>
      <dl className="divergence__numbers">
        {outcomes.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{formatCount(panel.outcomes[key])}</dd>
          </div>
        ))}
        <div>
          <dt>Resultado não classificado</dt>
          <dd>{formatCount(panel.unknown_documents)}</dd>
        </div>
      </dl>
      <p className="divergence__muted">
        Os resultados acima contam documentos, não a amostra estatística.
        {identified && onSelect && ' Clique no nome da turma para consultar todas essas decisões.'}
      </p>
      {panel.processes < minimum && (
        <p className="divergence__insufficient">
          Volume insuficiente: menos de {minimum} processos identificados; sem conclusão
          estatística.
        </p>
      )}
      {(panel.missing_process_documents > 0 || panel.repeated_documents > 0) && (
        <p className="divergence__muted">
          {formatCount(panel.missing_process_documents)} documentos sem processo identificado ·{' '}
          {formatCount(panel.repeated_documents)} documentos repetidos em processos.
        </p>
      )}
    </article>
  );
}

function SampleNumbers({ sample }: { sample: DivergenceSample }) {
  return (
    <div className="divergence__sample">
      <h5>{sample.panel}</h5>
      <p>
        <strong>{formatCount(sample.classified)}</strong> processos classificados de{' '}
        {formatCount(sample.processes)} na amostra
      </p>
      <p>
        Cobertura: {sample.coverage === null ? 'Não informada' : percent(sample.coverage * 100)} ·{' '}
        {formatCount(sample.unknown)} sem classificação
      </p>
      <dl className="divergence__numbers">
        {outcomes.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {formatCount(sample.outcomes[key])} ·{' '}
              {sample.classified
                ? percent((sample.outcomes[key] / sample.classified) * 100)
                : 'Percentual indisponível'}
            </dd>
          </div>
        ))}
      </dl>
      <p className="divergence__muted">
        Excluídos: {formatCount(sample.shared_processes_excluded)} processos compartilhados pelo
        par; {formatCount(sample.missing_process_documents)} documentos sem processo;{' '}
        {formatCount(sample.repeated_documents)} documentos repetidos.
      </p>
    </div>
  );
}

function Pair({ pair }: { pair: DivergencePair }) {
  const highlighted = pair.signal && pair.reason === 'difference';
  return (
    <details
      className={`divergence__pair${highlighted ? ' divergence__pair--signal' : ''}`}
      open={highlighted}
    >
      <summary>
        <span>
          {pair.left.panel} × {pair.right.panel}
        </span>
        <span className="divergence__reason">
          {highlighted && <WarningCircle size={16} aria-hidden="true" />}
          {!pair.signal && pair.reason === 'difference'
            ? 'Sem sinal estatístico confirmado.'
            : (DIVERGENCE_REASONS[pair.reason] ??
              'Sem conclusão: motivo não informado pela análise.')}
        </span>
        <span className="divergence__muted">
          {formatCount(pair.left.classified)} × {formatCount(pair.right.classified)} processos
          classificados · detalhes da comparação
        </span>
      </summary>
      <div className="divergence__samples">
        <SampleNumbers sample={pair.left} />
        <SampleNumbers sample={pair.right} />
      </div>
      {pair.adjusted_p !== null && (
        <p className="divergence__test">
          p ajustado (Holm): {pValue(pair.adjusted_p)}
          {pair.effect !== null &&
            ` · Maior diferença: ${(pair.effect * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} pontos percentuais`}
        </p>
      )}
    </details>
  );
}

export default function DivergencePanel({
  divergence: state,
  onRetry,
  onSelect,
  selectionDisabled,
  compact = false,
}: {
  divergence: DivergenceState;
  onRetry: () => void;
  onSelect?: (selection: DivergenceSelection) => void;
  selectionDisabled?: boolean;
  compact?: boolean;
}) {
  const [selectedGroup, setSelectedGroup] = useState('');
  const groupSelectId = useId();
  const data = state.status === 'loaded' ? state.divergence : null;
  const groups = new Map<
    string,
    { court: string; classCode: number | null; panels: DivergencePanelNumbers[] }
  >();
  for (const panel of data?.panels ?? []) {
    const key = JSON.stringify([panel.court, panel.class_code]);
    const group = groups.get(key) ?? {
      court: panel.court,
      classCode: panel.class_code,
      panels: [],
    };
    group.panels.push(panel);
    groups.set(key, group);
  }
  const activeGroup = groups.has(selectedGroup) ? selectedGroup : groups.keys().next().value;
  const visibleGroups = [...groups.entries()].filter(([key]) => !compact || key === activeGroup);
  const Comparisons = compact ? 'details' : 'div';
  return (
    <section
      className={`panorama divergence${compact ? ' divergence--compact' : ''}`}
      aria-labelledby="divergence-title"
      aria-busy={state.status === 'loading'}
    >
      <header className="panorama-card__header">
        <div>
          <p className="panorama__eyebrow">Comparação dentro do mesmo tribunal</p>
          <h3 id="divergence-title" className="panorama-card__title">
            Como as turmas decidiram o tema
          </h3>
        </div>
      </header>
      <p className="panorama__lead">
        Mesma pesquisa e filtros. A comparação separa tribunais e classes processuais e mantém
        visíveis as amostras insuficientes.
      </p>
      {state.status === 'idle' && (
        <p>Pesquise um tema para comparar os resultados das turmas do mesmo tribunal.</p>
      )}
      {state.status === 'loading' && <p role="status">Carregando os resultados por turma…</p>}
      {state.status === 'failed' && (
        <div role="alert" className="divergence__error">
          <p>{state.message}</p>
          <button type="button" onClick={onRetry}>
            Tentar novamente
          </button>
        </div>
      )}
      {data?.documents === 0 && (
        <p>
          Nenhuma decisão encontrada para os filtros aplicados. Ajuste os termos ou amplie o
          período.
        </p>
      )}
      {data && data.documents > 0 && (
        <>
          <details className="divergence__method-details" open={!compact}>
            <summary>Critérios da comparação</summary>
            <p className="divergence__method">
              {formatCount(data.documents)} decisões · {data.rule_version} · mínimo de{' '}
              {data.thresholds.minimum_classified_processes} processos distintos classificados por
              turma e {percent(data.thresholds.minimum_classification_coverage * 100)} de cobertura.
              Sinal exige p ajustado ≤ {data.thresholds.alpha.toLocaleString('pt-BR')} e diferença ≥{' '}
              {(data.thresholds.minimum_effect * 100).toLocaleString('pt-BR')} pontos percentuais.
            </p>
          </details>
          {compact && groups.size > 1 && (
            <div className="divergence__filter">
              <label htmlFor={groupSelectId}>Tribunal e classe processual</label>
              <select
                id={groupSelectId}
                value={activeGroup}
                onChange={(event) => setSelectedGroup(event.target.value)}
              >
                {[...groups.entries()].map(([key, group]) => (
                  <option key={key} value={key}>
                    {group.court} ·{' '}
                    {group.classCode === null
                      ? 'Classe não informada'
                      : `Classe CNJ ${group.classCode}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          {visibleGroups.map(([key, group]) => {
            const pairs = data.pairs.filter(
              (pair) => pair.court === group.court && pair.class_code === group.classCode,
            );
            return (
              <section
                className="divergence__group"
                key={key}
                aria-label={`${group.court} — ${group.classCode === null ? 'Classe não informada' : `Classe CNJ ${group.classCode}`}`}
              >
                <h4 className="divergence__group-title">
                  {group.court} ·{' '}
                  {group.classCode === null
                    ? 'Classe processual não informada'
                    : `Classe CNJ ${group.classCode}`}
                </h4>
                <div className="divergence__panels">
                  {group.panels.map((panel) => (
                    <PanelCard
                      key={panel.panel ?? 'missing'}
                      panel={panel}
                      minimum={data.thresholds.minimum_classified_processes}
                      onSelect={onSelect}
                      disabled={selectionDisabled}
                    />
                  ))}
                </div>
                {pairs.length ? (
                  <Comparisons className="divergence__pairs">
                    {compact && (
                      <summary>
                        Comparações estatísticas · {formatCount(pairs.length)}{' '}
                        {pairs.length === 1 ? 'par' : 'pares'}
                        {pairs.some((pair) => pair.signal)
                          ? ' · Sinal estatístico identificado'
                          : ''}
                      </summary>
                    )}
                    {pairs.map((pair) => (
                      <Pair key={JSON.stringify([pair.left.panel, pair.right.panel])} pair={pair} />
                    ))}
                  </Comparisons>
                ) : (
                  <p className="divergence__muted">
                    Sem conclusão: não há duas turmas com tribunal e classe identificados neste
                    grupo.
                  </p>
                )}
              </section>
            );
          })}
        </>
      )}
      <aside className="divergence__notice">
        <Info size={17} aria-hidden="true" />
        <p>
          Diferença estatística não comprova divergência jurídica nem prevê o resultado de um
          processo. A classificação é automática; confira as decisões e a competência das turmas.
        </p>
      </aside>
    </section>
  );
}
