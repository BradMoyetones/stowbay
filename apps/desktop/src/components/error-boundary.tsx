import { Component, type ReactNode } from 'react';
import { Button } from '@stowbay/ui/button';

/** If the interface fails to draw, shows how to get it back instead of a blank window. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
    state: { error: Error | null } = { error: null };

    static getDerivedStateFromError(error: Error) {
        return { error };
    }

    componentDidCatch(error: Error) {
        console.error('Stowbay crashed:', error);
    }

    render() {
        if (!this.state.error) return this.props.children;
        return (
            <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
                <div className="max-w-md">
                    <p className="text-base font-semibold">Algo salió mal</p>
                    <p className="mt-1 text-muted-foreground">Recargar suele solucionarlo.</p>
                    <p className="mt-3 rounded-lg bg-secondary px-3 py-2 wrap-anywhere select-text empty:hidden">
                        {this.state.error.message}
                    </p>
                </div>
                <Button onClick={() => window.location.reload()}>Recargar</Button>
            </div>
        );
    }
}
