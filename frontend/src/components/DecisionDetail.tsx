import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowSquareOut, WarningCircle } from '@phosphor-icons/react';

import { DecisionRequestError, getDecision, readThesis, type Decision } from '../api/decisions';
import { readCitedPrecedents } from '../api/precedents';
import CitedLegislation from './CitedLegislation';
import SaveDecisionButton from './SaveDecisionButton';
import CitedPrecedents from './CitedPrecedents';
import OpposingDecisions from './OpposingDecisions';
import RelatedDecisions from './RelatedDecisions';
import RelatedDoctrine from './RelatedDoctrine';
import {
  DELIBERATION_LABELS,
  deliberationStateOf,
  formatDate,
  normalizeOfficialUrl,
  normalizeText,
} from './decisionFormat';

type DetailState =
  | { status: 'loading' }
  | { status: 'loaded'; decision: Decision }
  | { status: 'not-found' }
  | { status: 'failed' };

type DecisionDetailProps = {
  id: string;
  source: string;
  identifier: string;
  query?: string;
  // The way back out of this decision, when there is one to offer.
  back?: { label: string; onClick: () => void };
};

type MetadataItem = { label: string; value: string };

// Only what the decision actually carries. An absent field is left out rather
// than shown with an empty value, so no label stands alone.
function metadataOf(decision: Decision): MetadataItem[] {
  const judged = formatDate(decision.judged_on);
  const published = formatDate(decision.published_on);
  const vote = deliberationStateOf(decision.deliberation, decision.outcome);

  const items: (MetadataItem | null)[] = [
    textItem('Número do processo', decision.case_number),
    textItem('Relator', decision.reporting_judge),
    textItem('Órgão julgador', decision.judging_body),
    vote ? { label: 'Deliberação', value: DELIBERATION_LABELS[vote] } : null,
    decision.class_code !== null && Number.isFinite(decision.class_code)
      ? { label: 'Classe processual (código CNJ)', value: String(decision.class_code) }
      : null,
    judged ? { label: 'Data do julgamento', value: judged } : null,
    published ? { label: 'Data da publicação', value: published } : null,
  ];

  // Neither date on its own: the reference date the API always sends, named for
  // what it is rather than passed off as one of the two.
  if (!judged && !published) {
    const decided = formatDate(decision.decided_on);
    items.push(decided ? { label: 'Data da decisão', value: decided } : null);
  }

  return items.filter((item): item is MetadataItem => item !== null);
}

function textItem(label: string, value: string | null): MetadataItem | null {
  const normalized = normalizeText(value);
  return normalized ? { label, value: normalized } : null;
}

function DecisionDetail({ id, source, identifier, query, back }: DecisionDetailProps) {
  const [state, setState] = useState<DetailState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Opening another decision remounts this panel; a retry runs this again.
    // Either way the request in flight is abandoned, so a late answer never
    // replaces the one on screen.
    const controller = new AbortController();
    let active = true;

    getDecision(source, identifier, { signal: controller.signal }).then(
      (decision) => {
        if (active) {
          setState({ status: 'loaded', decision });
        }
      },
      (error: unknown) => {
        if (!active) {
          return;
        }
        const missing = error instanceof DecisionRequestError && error.status === 404;
        setState({ status: missing ? 'not-found' : 'failed' });
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [source, identifier, attempt]);

  const retry = () => {
    setState({ status: 'loading' });
    setAttempt((current) => current + 1);
  };

  const titleId = `${id}-title`;

  return (
    <aside
      id={id}
      className="decision-detail"
      aria-labelledby={titleId}
      aria-busy={state.status === 'loading'}
    >
      {back && (
        <div className="decision-detail__toolbar">
          <button type="button" className="decision-detail__back" onClick={back.onClick}>
            <ArrowLeft size={16} aria-hidden="true" />
            {back.label}
          </button>
        </div>
      )}

      {state.status === 'loading' && (
        <>
          <h2 id={titleId} className="sr-only">
            Decisão
          </h2>
          <p className="search-state search-state--loading" role="status">
            Carregando decisão...
          </p>
        </>
      )}

      {state.status === 'not-found' && (
        <div className="search-state search-state--error" role="alert">
          <h2 id={titleId} className="decision-detail__state-title">
            Decisão não encontrada
          </h2>
          <p>
            Ela não está mais disponível na base. Decisões sob segredo de justiça também não são
            exibidas.
          </p>
        </div>
      )}

      {state.status === 'failed' && (
        <div className="search-state search-state--error" role="alert">
          <h2 id={titleId} className="decision-detail__state-title">
            Não foi possível carregar a decisão
          </h2>
          <p>Verifique a conexão e tente novamente.</p>
          <button type="button" className="search-state__retry" onClick={retry}>
            Tentar novamente
          </button>
        </div>
      )}

      {state.status === 'loaded' && (
        <DecisionContent decision={state.decision} titleId={titleId} query={query} />
      )}
    </aside>
  );
}

type DecisionContentProps = {
  decision: Decision;
  titleId: string;
  query?: string;
};

const DETAIL_TABS = [
  { key: 'ementa', label: 'Ementa' },
  { key: 'fundamentos', label: 'Fundamentos citados' },
  { key: 'proximas', label: 'Decisões próximas' },
  { key: 'doutrina', label: 'Doutrina relacionada' },
] as const;
type DetailTab = (typeof DETAIL_TABS)[number]['key'];

// Highlight only text actually present in the source, using React nodes.
// Search expressions never become HTML or a generated legal summary.
function highlighted(text: string, query?: string): ReactNode {
  const words = [
    ...new Set(
      (query?.match(/[\p{L}\p{N}]+/gu) ?? []).filter(
        (word) => word.length > 2 && !['AND', 'OR', 'NOT'].includes(word.toUpperCase()),
      ),
    ),
  ].sort((a, b) => b.length - a.length);
  if (!words.length) return text;
  const pattern = new RegExp(`(${words.join('|')})`, 'giu');
  return text
    .split(pattern)
    .map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part));
}

function DecisionContent({ decision, titleId, query }: DecisionContentProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('ementa');
  const [availableBlocks, setAvailableBlocks] = useState({
    legislation: false,
    related: false,
    opposing: false,
    doctrine: false,
  });
  const availabilityHandlers = useMemo(() => {
    const handler = (block: keyof typeof availableBlocks) => (available: boolean) =>
      setAvailableBlocks((current) =>
        current[block] === available ? current : { ...current, [block]: available },
      );
    return {
      legislation: handler('legislation'),
      related: handler('related'),
      opposing: handler('opposing'),
      doctrine: handler('doctrine'),
    };
  }, []);
  const precedents = readCitedPrecedents(decision.precedents);
  const visibleTabs = DETAIL_TABS.filter(
    (tab) =>
      tab.key === 'ementa' ||
      (tab.key === 'fundamentos' && (precedents.length > 0 || availableBlocks.legislation)) ||
      (tab.key === 'proximas' && (availableBlocks.related || availableBlocks.opposing)) ||
      (tab.key === 'doutrina' && availableBlocks.doctrine),
  );
  const selectedTab = visibleTabs.some((tab) => tab.key === activeTab) ? activeTab : 'ementa';
  const tabs = useRef<Partial<Record<DetailTab, HTMLButtonElement | null>>>({});
  const changeTabByKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = visibleTabs.findIndex((tab) => tab.key === selectedTab);
    const next =
      event.key === 'ArrowRight'
        ? (current + 1) % visibleTabs.length
        : event.key === 'ArrowLeft'
          ? (current + visibleTabs.length - 1) % visibleTabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? visibleTabs.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    const tab = visibleTabs[next].key;
    setActiveTab(tab);
    tabs.current[tab]?.focus();
  };
  const metadata = metadataOf(decision);
  const court = normalizeText(decision.court);
  const caseNumber = normalizeText(decision.case_number);
  // Under the title, as in the reference: who judged and when, from the same
  // fields the list below states in full. Only what the decision carries.
  const judged = formatDate(decision.judged_on);
  const published = formatDate(decision.published_on);
  const reference = formatDate(decision.decided_on);
  const byline = [
    normalizeText(decision.judging_body),
    judged
      ? `Julgado em ${judged}`
      : published
        ? `Publicado em ${published}`
        : reference
          ? `Data de referência: ${reference}`
          : '',
  ].filter(Boolean);
  const headline = caseNumber
    ? `Processo ${caseNumber}`
    : 'Decisão sem número de processo informado';

  return (
    <>
      <header className="decision-detail__header">
        <div className="decision-detail__topline">
          {court && <span className="decision-detail__court">{court}</span>}
          <div className="decision-detail__save">
            <SaveDecisionButton source={decision.source} identifier={decision.identifier} />
          </div>
        </div>
        <h2 id={titleId} tabIndex={-1} className="decision-detail__title">
          {highlighted(headline, query)}
        </h2>
        {byline.length > 0 && <p className="decision-detail__byline">{byline.join(' · ')}</p>}
        <p className="decision-detail__identity">
          {decision.source} · {decision.identifier}
        </p>
      </header>

      {metadata.length > 0 && (
        <div className="decision-detail__facts">
          <dl className="decision-detail__meta">
            {metadata.map((item) => (
              <div className="decision-detail__meta-item" key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div
        className="decision-detail__tabs"
        role="tablist"
        aria-label="Conteúdo da decisão"
        onKeyDown={changeTabByKey}
      >
        {visibleTabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`${titleId}-tab-${tab.key}`}
            aria-controls={`${titleId}-panel-${tab.key}`}
            aria-selected={selectedTab === tab.key}
            tabIndex={selectedTab === tab.key ? 0 : -1}
            ref={(element) => {
              tabs.current[tab.key] = element;
            }}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        className="decision-detail__panel"
        role="tabpanel"
        tabIndex={0}
        id={`${titleId}-panel-ementa`}
        aria-labelledby={`${titleId}-tab-ementa`}
        hidden={selectedTab !== 'ementa'}
      >
        <Ementa decision={decision} headingId={`${titleId}-ementa`} query={query} />
        <Thesis decision={decision} headingId={`${titleId}-tese`} />
        <Dispositive decision={decision} />
      </div>

      <div
        className="decision-detail__panel"
        role="tabpanel"
        tabIndex={0}
        id={`${titleId}-panel-fundamentos`}
        aria-labelledby={
          visibleTabs.some((tab) => tab.key === 'fundamentos')
            ? `${titleId}-tab-fundamentos`
            : undefined
        }
        hidden={selectedTab !== 'fundamentos'}
      >
        <CitedPrecedents precedents={precedents} headingId={`${titleId}-precedentes`} />

        {/* Beside the precedents, and after them: a súmula is read for what it
          settled, a statute for what it says, and the two are different kinds
          of ground. Everything in both blocks is the court's own. */}
        <CitedLegislation
          key={`legislacao:${decision.source}:${decision.identifier}`}
          source={decision.source}
          identifier={decision.identifier}
          headingId={`${titleId}-legislacao`}
          onAvailabilityChange={availabilityHandlers.legislation}
        />
      </div>

      <div
        className="decision-detail__panel"
        role="tabpanel"
        tabIndex={0}
        id={`${titleId}-panel-proximas`}
        aria-labelledby={
          visibleTabs.some((tab) => tab.key === 'proximas') ? `${titleId}-tab-proximas` : undefined
        }
        hidden={selectedTab !== 'proximas'}
      >
        {/* After everything the court itself cited, which is where the
          distinction `RF20` asks for becomes visible: above are the relations
          the court made, here the ones this tool computed. */}
        <RelatedDecisions
          key={`proximas:${decision.source}:${decision.identifier}`}
          source={decision.source}
          identifier={decision.identifier}
          ementa={decision.summary}
          headingId={`${titleId}-proximas`}
          onAvailabilityChange={availabilityHandlers.related}
        />

        {/* After the decisions on the same subject, and for the same reason they
          come after the precedents: those are near this one, these disagree
          with it, and the disagreement only reads once the subject is near. */}
        <OpposingDecisions
          key={`contrarias:${decision.source}:${decision.identifier}`}
          source={decision.source}
          identifier={decision.identifier}
          headingId={`${titleId}-contrarias`}
          onAvailabilityChange={availabilityHandlers.opposing}
        />
      </div>

      <div
        className="decision-detail__panel"
        role="tabpanel"
        tabIndex={0}
        id={`${titleId}-panel-doutrina`}
        aria-labelledby={availableBlocks.doctrine ? `${titleId}-tab-doutrina` : undefined}
        hidden={selectedTab !== 'doutrina'}
      >
        {/* Last, because it is the furthest from the decision: what it settled,
          what it cited, what reads like it, and what other people wrote. */}
        <RelatedDoctrine
          key={`${decision.source}:${decision.identifier}`}
          source={decision.source}
          identifier={decision.identifier}
          headingId={`${titleId}-doutrina`}
          onAvailabilityChange={availabilityHandlers.doctrine}
        />
      </div>

      <OfficialSource decision={decision} />
    </>
  );
}

// Open, not folded: the detail is the reading screen, and someone who got this
// far wants the thesis. The list folds it because six cards open stop being
// scannable; here there is one.
//
// The label carries the origin. These are the court's own words, so they can
// be quoted as they stand — and on a screen that will also show what we
// inferred, the reader has to tell the two apart without being told.
function Thesis({ decision, headingId }: { decision: Decision; headingId: string }) {
  const thesis = readThesis(decision.thesis);

  if (thesis.length === 0) {
    return null;
  }

  return (
    <section className="decision-detail__thesis" aria-labelledby={headingId}>
      <h3 id={headingId} className="decision-detail__section-title">
        Tese firmada pelo tribunal
      </h3>
      <ol className="decision-detail__thesis-list">
        {thesis.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ol>
    </section>
  );
}

// The national court council's order, with the names the backend recognises
// them by. The API sends the sections without the labels the court wrote, so
// these name them. "Dispositivo" covers both "DISPOSITIVO" and "DISPOSITIVO E
// TESE": naming a thesis the court may not have stated would be false.
const SECTIONS = [
  { key: 'case', label: 'I. Caso em exame' },
  { key: 'question', label: 'II. Questão em discussão' },
  { key: 'reasoning', label: 'III. Razões de decidir' },
  { key: 'ruling', label: 'IV. Dispositivo' },
] as const;

type EmentaProps = { decision: Decision; headingId: string; query?: string };

// The whole ementa, as the court wrote it, never the search snippet. The
// detail is read without a search term, so every field is plain text and React
// renders it as text: nothing from the API is ever parsed as HTML.
function Ementa({ decision, headingId, query }: EmentaProps) {
  const sections = decision.sections;
  const summary = decision.summary ?? '';
  // The contract answers `sections` only with all four found. Should one still
  // come back empty, the complete text is shown instead of an empty heading.
  const structured =
    sections !== null && SECTIONS.every(({ key }) => normalizeText(sections[key]) !== '');

  return (
    <section className="decision-detail__reading" aria-labelledby={headingId}>
      <h3 id={headingId} className="decision-detail__section-title">
        Ementa
      </h3>

      {structured ? (
        <>
          {normalizeText(sections.headnote) && (
            <p className="decision-detail__headnote">{highlighted(sections.headnote, query)}</p>
          )}

          {SECTIONS.map(({ key, label }) => (
            <section
              key={key}
              className="decision-detail__part"
              aria-labelledby={`${headingId}-${key}`}
            >
              <h4 id={`${headingId}-${key}`} className="decision-detail__part-title">
                {label}
              </h4>
              <p className="decision-detail__text">{highlighted(sections[key], query)}</p>
            </section>
          ))}
        </>
      ) : normalizeText(summary) ? (
        <p className="decision-detail__text">{highlighted(summary, query)}</p>
      ) : (
        <p className="decision-detail__missing">
          A ementa desta decisão não está disponível. Consulte o documento na fonte oficial.
        </p>
      )}
    </section>
  );
}

type DispositiveProps = { decision: Decision };

// The sentence the deliberation was read from, so it can be checked.
function Dispositive({ decision }: DispositiveProps) {
  const outcome = normalizeText(decision.outcome);

  if (!outcome) {
    return null;
  }

  return (
    <p className="decision-detail__dispositive">
      <span className="decision-detail__dispositive-label">Dispositivo</span>
      {outcome}
    </p>
  );
}

type OfficialSourceProps = { decision: Decision };

// What tells one judgement of a case from another on the court's list: when it
// was judged, which panel judged it and under which class. Only what the
// decision actually carries — a label with nothing after it helps nobody.
function identifiers(decision: Decision): string {
  return (
    [
      formatDate(decision.judged_on),
      normalizeText(decision.judging_body),
      decision.class_code !== null && Number.isFinite(decision.class_code)
        ? `classe ${decision.class_code}`
        : null,
    ]
      .filter(Boolean)
      .join(' · ') || 'pela data de julgamento'
  );
}

// The same rule as the result card: only a real web address becomes a link,
// and one the load found broken is shown as unavailable rather than followed.
// Nothing here asks the court's site anything.
function OfficialSource({ decision }: OfficialSourceProps) {
  const officialUrl = normalizeOfficialUrl(decision.source_url);
  const available = officialUrl !== null && decision.source_url_reachable !== false;
  const court = normalizeText(decision.court);
  // The identifier in the link names the case, not the judgement, for part of
  // the collection — so the court's page opens a list and the reader has to
  // recognise theirs. Said here, beside the link, because afterwards they are
  // already on the court's site with no way to tell which line is this one.
  const shared = available && decision.source_url_shared === true;

  return (
    <section className="official-source" aria-label="Fonte oficial">
      <div className="official-source__text">
        <p className="official-source__title">Documento oficial como referência principal</p>
        <p className="official-source__detail">
          {available
            ? `A decisão no site do ${court || 'tribunal'} prevalece sobre qualquer conteúdo desta página.`
            : 'Link indisponível no momento.'}
        </p>

        {shared && (
          <p className="official-source__warning">
            <WarningCircle size={15} weight="fill" aria-hidden="true" />
            <span>
              Este processo teve mais de um julgamento, e o site do tribunal pode listar todos.
              Identifique o seu por <strong>{identifiers(decision)}</strong>.
            </span>
          </p>
        )}
      </div>

      {available ? (
        <a
          className="official-source__action"
          href={officialUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ArrowSquareOut size={16} aria-hidden="true" />
          Abrir fonte oficial
          <span className="sr-only"> (abre em nova aba)</span>
        </a>
      ) : (
        <span
          className="official-source__action official-source__action--disabled"
          role="link"
          aria-disabled="true"
          tabIndex={-1}
        >
          Abrir fonte oficial
          <span className="sr-only"> (indisponível)</span>
        </span>
      )}
    </section>
  );
}

export default DecisionDetail;
