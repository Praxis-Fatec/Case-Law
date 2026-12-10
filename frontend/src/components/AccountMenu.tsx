import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  CaretDown,
  Database,
  Flag,
  Receipt,
  SignOut,
  UsersThree,
  X,
} from '@phosphor-icons/react';
import { COVERAGE_PATH, type CoverageEntry } from '../pages/CoveragePage';
import { REPORTS_PATH } from '../pages/ReportsPage';
import { TEAM_PATH } from '../pages/TeamPage';
import { USAGE_PATH } from '../pages/UsagePage';
import { useSession } from '../session/sessionContext';

export default function AccountMenu({ coverageState }: { coverageState: CoverageEntry }) {
  const session = useSession();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const person = session.status === 'signed in' ? session.person : null;
  const initials = person?.name.trim().split(/\s+/).filter(Boolean);
  const avatar = initials?.length
    ? `${initials[0][0]}${initials.length > 1 ? initials[initials.length - 1][0] : ''}`.toUpperCase()
    : '';

  useEffect(() => {
    if (!open) return;
    const element = dialog.current!;
    const opener = trigger.current;
    element.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, [open]);

  if (!person) return null;
  const role = person.role === 'gerente' ? 'Gerente' : 'Usuário';
  const close = () => setOpen(false);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="account-trigger"
        aria-label={`Abrir menu de ${person.name}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(true)}
      >
        <span className="account-avatar" aria-hidden="true">
          {avatar}
        </span>
        <span className="account-trigger__text">
          <strong>{person.name}</strong>
          <span>{role}</span>
        </span>
        <CaretDown size={14} aria-hidden="true" className="account-trigger__caret" />
      </button>
      {open && (
        <dialog
          ref={dialog}
          id={id}
          className="account-panel"
          aria-labelledby={`${id}-title`}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div className="account-panel__surface">
            <header className="account-panel__header">
              <p className="account-panel__eyebrow">Minha conta</p>
              <h2 id={`${id}-title`}>Conta e acesso</h2>
              <button
                type="button"
                className="account-panel__close"
                aria-label="Fechar menu da conta"
                onClick={close}
                autoFocus
              >
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <section className="account-panel__person" aria-label="Conta conectada">
              <span className="account-avatar" aria-hidden="true">
                {avatar}
              </span>
              <div>
                <h3>{person.name}</h3>
                <p>{person.email}</p>
                <span>{role}</span>
              </div>
            </section>
            <nav className="account-panel__links" aria-label="Opções da conta">
              <NavLink
                to={COVERAGE_PATH}
                state={coverageState}
                replace={location.pathname === COVERAGE_PATH}
                onClick={close}
              >
                <Database size={20} aria-hidden="true" />
                <span>
                  <strong>Cobertura da base</strong>
                  <small>Fontes, períodos e dados disponíveis</small>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </NavLink>
              {person.role === 'gerente' && (
                <>
                  <NavLink to={TEAM_PATH} replace={location.pathname === TEAM_PATH} onClick={close}>
                    <UsersThree size={20} aria-hidden="true" />
                    <span>
                      <strong>Usuários</strong>
                      <small>Gerenciar contas e acessos</small>
                    </span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </NavLink>
                  <NavLink
                    to={REPORTS_PATH}
                    replace={location.pathname === REPORTS_PATH}
                    onClick={close}
                  >
                    <Flag size={20} aria-hidden="true" />
                    <span>
                      <strong>Reportes</strong>
                      <small>Consultar classificações contestadas</small>
                    </span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </NavLink>
                  <NavLink
                    to={USAGE_PATH}
                    replace={location.pathname === USAGE_PATH}
                    onClick={close}
                  >
                    <Receipt size={20} aria-hidden="true" />
                    <span>
                      <strong>Consumo</strong>
                      <small>Operações e unidades por usuário</small>
                    </span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </NavLink>
                </>
              )}
            </nav>
            <footer className="account-panel__footer">
              <button
                type="button"
                onClick={() => {
                  close();
                  session.signOut();
                }}
              >
                <SignOut size={18} aria-hidden="true" />
                Sair da conta
              </button>
            </footer>
          </div>
        </dialog>
      )}
    </>
  );
}
