import { Link, useLocation, useMatch } from 'react-router-dom';
import { BookmarkSimple } from '@phosphor-icons/react';
import { SAVED_SEARCHES_PATH, SAVED_SEARCHES_TRIGGER } from '../search/savedSearches';
import { useSavedDecisions } from '../search/savedDecisionsContext';

import { COVERAGE_PATH, type CoverageEntry } from '../pages/CoveragePage';
import { REPORTS_PATH } from '../pages/ReportsPage';
import { TEAM_PATH } from '../pages/TeamPage';
import { USAGE_PATH } from '../pages/UsagePage';
import AccountMenu from './AccountMenu';

type AppHeaderProps = {
  // Given the place where a screen may put its search, empty on the others.
  searchSlotRef?: (element: HTMLElement | null) => void;
  savedSearchCount?: number | null;
};

function AppHeader({ searchSlotRef, savedSearchCount }: AppHeaderProps) {
  const bookmarks = useSavedDecisions();
  const savedItemsCount =
    savedSearchCount == null ? null : savedSearchCount + (bookmarks?.items.length ?? 0);
  const location = useLocation();
  const onCoverage = useMatch(COVERAGE_PATH) !== null;
  const onTeam = useMatch(TEAM_PATH) !== null;
  const onReports = useMatch(REPORTS_PATH) !== null;
  const onUsage = useMatch(USAGE_PATH) !== null;
  // The search and a decision read inside it are the same screen: the list
  // stays mounted while the address changes.
  const onSearch = !onCoverage && !onTeam && !onReports && !onUsage;

  // Opened from the search, the entry behind the page is where the reader was
  // — the list, or a decision in it — so the way back is Back. Clicked again
  // on the page itself, it replaces the entry and keeps that knowledge, so
  // Back never lands on a second copy of the same page.
  //
  // From any other screen it is not: going back from the coverage landed on
  // the users list while the button said "voltar à pesquisa". What matters is
  // whether the search is the entry behind, not whether the app opened it.
  const state: CoverageEntry = onCoverage
    ? (location.state as CoverageEntry | null)
    : { fromApp: onSearch };

  return (
    <header className="app-header">
      <div className="app-header__brand-row">
        {/* The brand is the way home. It already points at the search, so a
            second link saying "Pesquisa" beside it would be two doors to the
            same room. */}
        <Link to="/" className="app-header__brand" aria-label="Jusmap — início">
          <img src="/jusmap-logo.png" alt="Jusmap" width="113" height="30" />
        </Link>
        {onSearch && <div ref={searchSlotRef} className="app-header__search" />}
        <nav className="app-header__nav" aria-label="Informações do sistema">
          <Link
            id={SAVED_SEARCHES_TRIGGER}
            to={SAVED_SEARCHES_PATH}
            replace={location.pathname === SAVED_SEARCHES_PATH}
            state={{ savedSearchesEntry: true }}
            className="app-header__link"
            aria-haspopup="dialog"
          >
            <BookmarkSimple size={15} weight="fill" aria-hidden="true" />
            <span className="app-header__title">Itens salvos</span>
            {savedItemsCount != null && (
              <span
                className="saved-items__badge"
                aria-label={`${savedItemsCount} ${savedItemsCount === 1 ? 'item salvo' : 'itens salvos'}`}
              >
                {savedItemsCount}
              </span>
            )}
          </Link>

          <AccountMenu coverageState={state} />
        </nav>
      </div>
    </header>
  );
}

export default AppHeader;
