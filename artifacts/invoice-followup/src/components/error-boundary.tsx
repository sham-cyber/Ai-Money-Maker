import {
  Component,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { getLocale, translate } from '@/lib/locale';

export interface ErrorFallbackProps {
  error: Error;
  resetError: () => void;
}

interface ErrorBoundaryProps {
  children: ReactNode;
  FallbackComponent?: ComponentType<ErrorFallbackProps>;
  /** Changing this clears a caught error. Pass the route to recover on navigation. */
  resetKey?: unknown;
}

interface ErrorBoundaryState {
  error: Error | null;
}

function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value;
  }
  if (typeof value === 'string') {
    return new Error(value);
  }
  try {
    return new Error(JSON.stringify(value));
  } catch {
    return new Error(String(value));
  }
}

function DefaultFallback({ error, resetError }: ErrorFallbackProps) {
  const t = (value: string) => translate(value, getLocale());
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#f7f5ee] p-4 text-[#193e35]">
      <div className="w-full max-w-lg rounded-2xl border border-[#e4dfd3] bg-[#fbfaf5] p-6 text-center shadow-sm sm:p-8">
        <p className="font-mono-ui text-[10px] font-bold uppercase tracking-[.2em] text-[#c2694f]">{t('Temporary page error')}</p>
        <h1 className="mt-2 text-xl font-semibold text-[#193e35]">
          {t('This page couldn’t load')}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#64766c]">
          {t('This is an unexpected loading error, not a “Coming soon” notice. Retry, go back, or return to the overview. If an action was in progress, check its status before repeating it.')}
        </p>
        {/* Dev only: messages can carry API responses and other internals. */}
        {import.meta.env.DEV ? (
          <pre className="mt-4 overflow-x-auto rounded-xl bg-[#f1eee5] p-3 text-left text-xs text-[#53675c]">
            {error.message || String(error)}
          </pre>
        ) : null}
        <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
          <button
            type="button"
            onClick={resetError}
            data-testid="button-error-retry"
            className="min-h-11 rounded-xl bg-[#286252] px-4 py-2 text-sm font-semibold text-[#fbf7ec] hover:bg-[#1e5144]"
          >
            {t('Try again')}
          </button>
          <button
            type="button"
            onClick={() => window.history.back()}
            data-testid="button-error-back"
            className="min-h-11 rounded-xl border border-[#d8d2c4] px-4 py-2 text-sm font-semibold text-[#42675c] hover:bg-[#f0eee5]"
          >
            {t('Go back')}
          </button>
          <a
            href={import.meta.env.BASE_URL}
            data-testid="link-error-home"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#d8d2c4] px-4 py-2 text-sm font-semibold text-[#42675c] hover:bg-[#f0eee5]"
          >
            {t('Overview')}
          </a>
        </div>
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: toError(error) };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(
      'ErrorBoundary caught an error:',
      toError(error),
      info.componentStack,
    );
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (
      this.state.error !== null &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.resetError();
    }
  }

  resetError = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (error === null) {
      return this.props.children;
    }
    const Fallback = this.props.FallbackComponent ?? DefaultFallback;
    return <Fallback error={error} resetError={this.resetError} />;
  }
}
