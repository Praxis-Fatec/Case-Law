import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatCount } from './coverageFormat';
import { useSessionState } from '../search/session';
import { CaretDown, Info } from '@phosphor-icons/react';
type Dimension = 'courts' | 'timeline' | 'outcomes' | 'precedents' | 'concentration' | 'divergence';
export default function PanoramaLayout({
  total,
  courts,
  temporal,
  outcomes,
  precedents,
  concentration,
  divergence,
}: {
  total?: number | null;
  courts: ReactNode;
  temporal: ReactNode;
  outcomes: ReactNode;
  precedents: ReactNode;
  concentration: ReactNode;
  divergence: ReactNode;
}) {
  const [expanded, setExpanded] = useSessionState<Dimension | null>('panoramaDimension', 'courts');
  const dimensions: {
    key: Dimension;
    title: string;
    category: string;
    content: ReactNode;
  }[] = [
    {
      key: 'courts',
      title: 'Onde o tema se concentra',
      category: 'Tribunais',
      content: courts,
    },
    {
      key: 'timeline',
      title: 'Como o volume mudou',
      category: 'Evolução',
      content: temporal,
    },
    {
      key: 'outcomes',
      title: 'Como os recursos foram julgados',
      category: 'Resultados',
      content: outcomes,
    },
    {
      key: 'precedents',
      title: 'Como os precedentes foram usados',
      category: 'Precedentes',
      content: precedents,
    },
    {
      key: 'concentration',
      title: 'Onde e por quem o tema é decidido',
      category: 'Órgãos e relatores',
      content: concentration,
    },
    {
      key: 'divergence',
      title: 'Como as turmas do mesmo tribunal decidiram',
      category: 'Diferenças entre turmas',
      content: divergence,
    },
  ];
  return (
    <div className="panorama-overview">
      <header className="panorama-overview__header">
        <h1>Panorama do recorte</h1>
        <p>
          {total == null
            ? ''
            : `${formatCount(total)} ${total === 1 ? 'documento no recorte' : 'documentos no recorte'}. `}
          Selecione um indicador para abrir as decisões que o compõem.
        </p>
      </header>
      <p className="panorama-overview__coverage">
        Os volumes dependem da cobertura, do período e dos filtros da busca.{' '}
        <Link to="/cobertura" state={{ fromApp: true }}>
          Consultar cobertura
        </Link>
      </p>
      <div className="panorama-dimensions">
        {dimensions.map((dimension) => {
          const open = expanded === dimension.key;
          return (
            <section
              className={`panorama-dimension panorama-dimension--${dimension.key}`}
              key={dimension.key}
            >
              <h2 className="panorama-dimension__heading">
                <button
                  type="button"
                  className="panorama-dimension__toggle"
                  aria-label={dimension.title}
                  aria-expanded={open}
                  aria-controls={`dimension-${dimension.key}`}
                  id={`dimension-${dimension.key}-title`}
                  onClick={() => setExpanded(open ? null : dimension.key)}
                >
                  <strong className="panorama-dimension__category">{dimension.category}</strong>
                  <span className="panorama-dimension__description">
                    ·{' '}
                    {
                      {
                        courts: 'Onde o tema aparece no recorte',
                        timeline: 'Ano de julgamento',
                        outcomes: 'Desfechos identificados no recorte',
                        precedents: 'Referências citadas',
                        concentration: 'Quem julgou os casos',
                        divergence: 'Desfecho por órgão do mesmo tribunal',
                      }[dimension.key]
                    }
                  </span>
                  <CaretDown className="panorama-dimension__caret" size={16} aria-hidden="true" />
                </button>
              </h2>
              <div
                id={`dimension-${dimension.key}`}
                className="panorama-dimension__content"
                role="region"
                aria-labelledby={`dimension-${dimension.key}-title`}
                hidden={!open}
              >
                {dimension.content}
              </div>
            </section>
          );
        })}
      </div>
      <footer className="panorama-overview__footer">
        <Info size={15} aria-hidden="true" />
        Frequência não representa relevância jurídica.
      </footer>
    </div>
  );
}
