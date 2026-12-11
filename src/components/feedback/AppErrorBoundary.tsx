import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type PropsWithChildren, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { i18n } from '@/i18n';

interface AppErrorBoundaryProps extends PropsWithChildren {
  readonly resetKey?: string;
}

interface AppErrorBoundaryState {
  readonly hasError: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  public override state: AppErrorBoundaryState = {
    hasError: false,
  };

  public static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error(
        '[AppErrorBoundary] Unhandled rendering error:',
        error,
        errorInfo.componentStack,
      );
    }
  }

  public override componentDidUpdate(prevProps: AppErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private readonly handleRetry = (): void => {
    this.setState({ hasError: false });
  };

  private readonly handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="mx-auto flex min-h-[280px] max-w-xl items-center justify-center p-6"
      >
        <Card className="w-full">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-destructive-foreground">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              {i18n.t('errors:boundary.title')}
            </CardTitle>
            <CardDescription>{i18n.t('errors:boundary.description')}</CardDescription>
          </CardHeader>
          <CardFooter className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={this.handleRetry}>
              <RotateCcw aria-hidden="true" />
              {i18n.t('errors:boundary.retry')}
            </Button>
            <Button size="sm" variant="outline" onClick={this.handleReload}>
              <RefreshCw aria-hidden="true" />
              {i18n.t('errors:boundary.reload')}
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }
}
