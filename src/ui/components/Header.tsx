import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Route, Session } from '@/src/types';
import { HN_ORIGIN, NAV, SEARCH_URL } from '@/src/hn/urls';
import { useOpenSettings, useOpenAccount } from '../util';
import { Close, SearchIcon, Settings, UserIcon, YCombinator } from './icons';

export function Header({ route, session }: { route: Route; session: Session }) {
  const openSettings = useOpenSettings();
  const openAccount = useOpenAccount();
  return (
    <header className="ehn-header">
      <div className="ehn-header-inner">
        <a className="ehn-logo" href={`${HN_ORIGIN}/news`}>
          <span className="ehn-logo-mark">
            <YCombinator />
          </span>
          Hacker News
        </a>
        <nav className="ehn-nav">
          {NAV.map((n) => (
            <a
              key={n.path}
              href={`${HN_ORIGIN}/${n.path}`}
              className={route.kind === 'storylist' && route.list === n.slug ? 'active' : ''}
            >
              {n.label}
            </a>
          ))}
        </nav>
        <div className="ehn-header-right">
          <ToolbarSearch />
          <button
            className="ehn-iconbtn"
            title="Settings"
            aria-label="Settings"
            onClick={openSettings}
          >
            <Settings />
          </button>
          <button
            className="ehn-iconbtn"
            title={session.loggedIn ? (session.username ?? 'Account') : 'Log in'}
            aria-label={session.loggedIn ? 'Account' : 'Log in'}
            onClick={openAccount}
          >
            <UserIcon />
          </button>
        </div>
      </div>
    </header>
  );
}

function ToolbarSearch() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (container.current && !event.composedPath().includes(container.current) && !input.current?.value) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  return (
    <div
      ref={container}
      className="ehn-search"
      onKeyDown={(e) => {
        if (open && e.key === 'Escape' && !input.current?.value) {
          e.preventDefault();
          flushSync(() => setOpen(false));
          toggle.current?.focus();
        }
      }}
    >
      <form className="ehn-search-form" data-open={open} role="search" action={SEARCH_URL} method="get">
        <input
          ref={input}
          type="text"
          role="searchbox"
          inputMode="search"
          enterKeyHint="search"
          name="q"
          aria-label="Search Hacker News"
          placeholder="Search Hacker News"
          disabled={!open}
          required
        />
        <button
          className="ehn-iconbtn ehn-search-clear"
          type="button"
          aria-label="Clear search"
          onClick={() => {
            if (!input.current) return;
            input.current.focus();
            input.current.value = '';
          }}
        >
          <Close />
        </button>
        <button
          ref={toggle}
          className="ehn-iconbtn"
          type={open ? 'submit' : 'button'}
          title={open ? 'Submit search' : 'Search Hacker News'}
          aria-label={open ? 'Submit search' : 'Search Hacker News'}
          aria-expanded={open}
          onClick={(e) => {
            if (open) return;
            e.preventDefault();
            flushSync(() => setOpen(true));
            input.current?.focus();
          }}
        >
          <SearchIcon />
        </button>
      </form>
    </div>
  );
}
